import { Prisma, RecipeVisibility } from "@prisma/client";
import { getWorkOS } from "@workos-inc/authkit-nextjs";
import { NextResponse } from "next/server";
import { resolveActiveMembership } from "@/lib/auth-context";
import {
  buildMcpUnauthorizedHeaders,
  getMcpOAuthConfig,
  isAllowedMcpOrigin,
  verifyWorkosMcpJwt,
  type VerifiedMcpClaims,
} from "@/lib/mcp-auth";
import { handleMcpJsonRpc, type McpRecipeDetail, type McpRecipeSummary, type McpToolBackend } from "@/lib/mcp-server";
import { prisma } from "@/lib/prisma";

const MAX_MCP_BODY_BYTES = 64 * 1024;
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

async function readMcpBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get("content-length")) > MAX_MCP_BODY_BYTES) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return body + decoder.decode();
      bytes += value.byteLength;
      if (bytes > MAX_MCP_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

async function resolveMcpUserAndHousehold(
  claims: VerifiedMcpClaims,
): Promise<{ userId: string; householdId: string } | null> {
  const dbUser = await prisma.user.findUnique({
    where: { workosUserId: claims.workosUserId },
    select: { id: true },
  });
  if (!dbUser) return null;

  if (claims.organizationId) {
    // Verify live WorkOS org membership so removed members lose MCP access immediately.
    try {
      const active = await getWorkOS().userManagement.listOrganizationMemberships({
        organizationId: claims.organizationId,
        userId: claims.workosUserId,
        statuses: ["active"],
        limit: 1,
      });
      if (active.data.length === 0) {
        await prisma.householdMember.deleteMany({
          where: { userId: dbUser.id, household: { workosOrganizationId: claims.organizationId } },
        });
        return null;
      }
    } catch {
      return null;
    }
  }

  const membership = await resolveActiveMembership(dbUser.id, claims.organizationId);
  if (!membership) return null;

  return { userId: dbUser.id, householdId: membership.householdId };
}

const recipeDetailsInclude = {
  ingredients: { orderBy: { position: "asc" } },
  steps: { orderBy: { position: "asc" } },
} satisfies Prisma.RecipeInclude;

function serializeRecipe(recipe: Prisma.RecipeGetPayload<{ include: typeof recipeDetailsInclude }>): McpRecipeDetail {
  return {
    id: recipe.id,
    title: recipe.title,
    description: recipe.description,
    notes: recipe.notes,
    servings: recipe.servings,
    totalTimeMinutes: recipe.totalTimeMinutes,
    tags: recipe.tags,
    imageUrl: recipe.imageUrl,
    ingredients: recipe.ingredients.map(({ name, quantity, unit, notes, component }) => ({
      name,
      quantity: quantity === null ? null : Number(quantity),
      unit,
      notes,
      component,
    })),
    steps: recipe.steps.map(({ position, instruction, component, durationMinutes }) => ({
      position,
      instruction,
      component,
      durationMinutes,
    })),
  };
}

function createBackend(userId: string, householdId: string): McpToolBackend {
  return {
    searchRecipes: ({ query, maxMinutes, tag, limit }) => {
      const matchQuery = query ? Prisma.sql`AND (
        strpos(lower(r.title), lower(${query})) > 0
        OR strpos(lower(r.description), lower(${query})) > 0
        OR EXISTS (SELECT 1 FROM unnest(r.tags) AS tag WHERE strpos(lower(tag), lower(${query})) > 0)
        OR EXISTS (
          SELECT 1 FROM "RecipeIngredient" i
          WHERE i."recipeId" = r.id AND strpos(lower(i.name), lower(${query})) > 0
        )
      )` : Prisma.empty;
      const matchTag = tag ? Prisma.sql`AND EXISTS (
        SELECT 1 FROM unnest(r.tags) AS tag WHERE lower(tag) = lower(${tag})
      )` : Prisma.empty;
      const matchTime = maxMinutes ? Prisma.sql`AND r."totalTimeMinutes" <= ${maxMinutes}` : Prisma.empty;

      return prisma.$queryRaw<McpRecipeSummary[]>(Prisma.sql`
        SELECT r.id, r.title, r.description, r.servings, r."totalTimeMinutes", r.tags
        FROM "Recipe" r
        WHERE r."householdId" = ${householdId} AND r."deletedAt" IS NULL
          ${matchQuery} ${matchTag} ${matchTime}
        ORDER BY r."updatedAt" DESC, r.id DESC
        LIMIT ${limit}
      `);
    },
    getRecipe: async (recipeId) => {
      const recipe = await prisma.recipe.findFirst({
        where: { id: recipeId, householdId, deletedAt: null },
        include: recipeDetailsInclude,
      });
      return recipe ? serializeRecipe(recipe) : null;
    },
    createRecipe: async (input) => {
      const created = await prisma.recipe.create({
        data: {
          householdId,
          createdById: userId,
          title: input.title,
          description: input.description,
          notes: input.notes,
          servings: input.servings,
          totalTimeMinutes: input.totalTimeMinutes,
          tags: input.tags,
          imageUrl: input.imageUrl,
          visibility: RecipeVisibility.PRIVATE,
          ingredients: { create: input.ingredients },
          steps: { create: input.steps },
        },
        include: recipeDetailsInclude,
      });
      return serializeRecipe(created);
    },
  };
}

export async function POST(request: Request) {
  const oauthConfig = getMcpOAuthConfig();
  if (!oauthConfig) {
    return NextResponse.json(
      { error: "MCP OAuth is not configured on this server." },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  if (!isAllowedMcpOrigin(request.headers.get("origin"), oauthConfig)) {
    return NextResponse.json(
      { error: "Forbidden origin" },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const claims = await verifyWorkosMcpJwt(request.headers.get("authorization"), oauthConfig);
  if (!claims) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: buildMcpUnauthorizedHeaders(oauthConfig) },
    );
  }

  const actor = await resolveMcpUserAndHousehold(claims);
  if (!actor) {
    return NextResponse.json(
      {
        error: "Authenticated with WorkOS, but no Picknic household profile exists yet. Sign in to Picknic in your browser once to finish setup.",
      },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  let body: unknown;
  try {
    const rawText = await readMcpBody(request);
    if (rawText === null) {
      return NextResponse.json(
        { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request payload too large." } },
        { status: 413, headers: NO_STORE_HEADERS },
      );
    }
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const backend = createBackend(actor.userId, actor.householdId);

  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > 20) {
      return NextResponse.json(
        { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid JSON-RPC batch." } },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    const responses = (await Promise.all(body.map((item) => handleMcpJsonRpc(item, backend)))).filter(
      (item) => item !== null,
    );
    if (responses.length === 0) {
      return new NextResponse(null, { status: 202, headers: NO_STORE_HEADERS });
    }
    return NextResponse.json(responses, { headers: NO_STORE_HEADERS });
  }

  const response = await handleMcpJsonRpc(body, backend);
  if (response === null) {
    return new NextResponse(null, { status: 202, headers: NO_STORE_HEADERS });
  }
  return NextResponse.json(response, { headers: NO_STORE_HEADERS });
}
