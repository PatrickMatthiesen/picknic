import { getSupportedRecipeImageUrl } from "@/lib/recipe-display";
import {
  normalizeIngredients,
  normalizeOptionalMinutes,
  normalizeSteps,
  normalizeTags,
  RecipeInputError,
} from "@/lib/recipe-input";

type NormalizedIngredientInput = ReturnType<typeof normalizeIngredients>[number];
type NormalizedStepInput = ReturnType<typeof normalizeSteps>[number];

export const MCP_PROTOCOL_VERSION = "2025-03-26";

export type JsonRpcRequest = {
  jsonrpc?: unknown;
  id?: string | number | null;
  method?: unknown;
  params?: unknown;
};

export type JsonRpcResponse = {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
};

export type McpRecipeSummary = {
  id: string;
  title: string;
  description: string | null;
  servings: number;
  totalTimeMinutes: number | null;
  tags: string[];
};

export type McpRecipeDetail = McpRecipeSummary & {
  notes: string | null;
  imageUrl: string | null;
  ingredients: Array<{
    name: string;
    quantity: number | null;
    unit: string | null;
    notes: string | null;
    component: string | null;
  }>;
  steps: Array<{
    position: number;
    instruction: string;
    component: string | null;
    durationMinutes: number | null;
  }>;
};

export type CreateRecipeInput = {
  title: string;
  description: string | null;
  notes: string | null;
  servings: number;
  totalTimeMinutes: number | null;
  tags: string[];
  imageUrl: string | null;
  ingredients: NormalizedIngredientInput[];
  steps: NormalizedStepInput[];
};

export type McpToolBackend = {
  searchRecipes: (args: { query?: string; maxMinutes?: number; tag?: string; limit: number }) => Promise<McpRecipeSummary[]>;
  getRecipe: (recipeId: string) => Promise<McpRecipeDetail | null>;
  createRecipe: (input: CreateRecipeInput) => Promise<McpRecipeDetail>;
};

export const MCP_TOOLS = [
  {
    name: "search_recipes",
    description: "Search recipes in the user's Picknic household cookbook by title, ingredient, tag, or max cook time.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search text matching title, description, tags, or ingredients." },
        maxMinutes: { type: "integer", minimum: 1, description: "Optional maximum total time in minutes." },
        tag: { type: "string", description: "Optional tag filter (e.g. 'quick', 'sauce', 'vegetarian')." },
        limit: { type: "integer", minimum: 1, maximum: 25, default: 10 },
      },
    },
  },
  {
    name: "get_recipe",
    description: "Fetch full recipe details including ingredients, components, steps, and notes by recipe ID.",
    inputSchema: {
      type: "object",
      required: ["recipeId"],
      properties: {
        recipeId: { type: "string", description: "The Picknic recipe ID." },
      },
    },
  },
  {
    name: "create_recipe",
    description: "Add a new private recipe to the user's Picknic household cookbook.",
    inputSchema: {
      type: "object",
      required: ["title", "ingredients", "steps"],
      properties: {
        title: { type: "string", description: "Recipe title." },
        description: { type: "string", description: "Short summary of the dish." },
        notes: { type: "string", description: "Optional cooking tips or personal notes." },
        servings: { type: "integer", minimum: 1, default: 4 },
        totalTimeMinutes: { type: "integer", minimum: 1 },
        tags: { type: "array", items: { type: "string" } },
        imageUrl: { type: "string", description: "Optional HTTP(S) image URL." },
        ingredients: {
          type: "array",
          items: {
            type: "object",
            required: ["name"],
            properties: {
              name: { type: "string" },
              quantity: { type: "number" },
              unit: { type: "string" },
              notes: { type: "string" },
              component: { type: "string", description: "Optional component group (e.g. 'Sauce', 'Dough')." },
            },
          },
        },
        steps: {
          type: "array",
          items: {
            type: "object",
            required: ["instruction"],
            properties: {
              instruction: { type: "string" },
              component: { type: "string" },
              durationMinutes: { type: "integer", minimum: 1 },
            },
          },
        },
      },
    },
  },
] as const;

function rpcError(id: string | number | null, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function toolTextResult(payload: unknown, isError = false) {
  return {
    content: [{ type: "text", text: typeof payload === "string" ? payload : JSON.stringify(payload, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

export async function handleMcpJsonRpc(
  request: unknown,
  backend: McpToolBackend,
): Promise<JsonRpcResponse | null> {
  if (!request || typeof request !== "object" || Array.isArray(request)) {
    return rpcError(null, -32600, "Invalid JSON-RPC 2.0 request.");
  }

  const req = request as JsonRpcRequest;
  const rawId = req.id;
  if (rawId !== undefined && rawId !== null && typeof rawId !== "string" && typeof rawId !== "number") {
    return rpcError(null, -32600, "Invalid JSON-RPC 2.0 request id.");
  }
  const id = rawId ?? null;

  if (req.jsonrpc !== "2.0" || typeof req.method !== "string") {
    return rpcError(id, -32600, "Invalid JSON-RPC 2.0 request.");
  }

  if (rawId === undefined) return null;

  if (req.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "picknic", version: "1.0.0" },
      },
    };
  }

  if (req.method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }

  if (req.method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
  }

  if (req.method === "tools/call") {
    const params = (req.params && typeof req.params === "object" ? req.params : {}) as {
      name?: unknown;
      arguments?: unknown;
    };
    const toolName = typeof params.name === "string" ? params.name : "";
    const args = (params.arguments && typeof params.arguments === "object" ? params.arguments : {}) as Record<
      string,
      unknown
    >;

    try {
      if (toolName === "search_recipes") {
        const query = typeof args.query === "string" ? args.query.trim().slice(0, 120) || undefined : undefined;
        const tag = typeof args.tag === "string" ? args.tag.trim().slice(0, 60) || undefined : undefined;
        const maxMinutes = typeof args.maxMinutes === "number" && Number.isInteger(args.maxMinutes) && args.maxMinutes > 0
          ? Math.min(1440, args.maxMinutes)
          : undefined;
        const limit = typeof args.limit === "number" && Number.isFinite(args.limit)
          ? Math.min(25, Math.max(1, Math.floor(args.limit)))
          : 10;
        const recipes = await backend.searchRecipes({ query, maxMinutes, tag, limit });
        return { jsonrpc: "2.0", id, result: toolTextResult({ count: recipes.length, recipes }) };
      }

      if (toolName === "get_recipe") {
        const recipeId = typeof args.recipeId === "string" ? args.recipeId.trim().slice(0, 128) : "";
        if (!recipeId) {
          return { jsonrpc: "2.0", id, result: toolTextResult("recipeId is required.", true) };
        }
        const recipe = await backend.getRecipe(recipeId);
        if (!recipe) {
          return { jsonrpc: "2.0", id, result: toolTextResult("Recipe not found.", true) };
        }
        return { jsonrpc: "2.0", id, result: toolTextResult(recipe) };
      }

      if (toolName === "create_recipe") {
        const title = typeof args.title === "string" ? args.title.trim().slice(0, 200) : "";
        if (!title) {
          return { jsonrpc: "2.0", id, result: toolTextResult("title is required.", true) };
        }
        if (Array.isArray(args.ingredients) && args.ingredients.length > 100) {
          return { jsonrpc: "2.0", id, result: toolTextResult("Too many ingredients (max 100).", true) };
        }
        if (Array.isArray(args.steps) && args.steps.length > 100) {
          return { jsonrpc: "2.0", id, result: toolTextResult("Too many steps (max 100).", true) };
        }
        const imageUrlInput = typeof args.imageUrl === "string" ? args.imageUrl.trim() : "";
        const imageUrl = imageUrlInput ? getSupportedRecipeImageUrl(imageUrlInput) : null;
        if (imageUrlInput && !imageUrl) {
          return { jsonrpc: "2.0", id, result: toolTextResult("imageUrl must be an HTTP(S) URL or local path.", true) };
        }

        try {
          const ingredients = normalizeIngredients(args.ingredients);
          const steps = normalizeSteps(args.steps);
          if (ingredients.length === 0) {
            return { jsonrpc: "2.0", id, result: toolTextResult("At least one ingredient is required.", true) };
          }
          if (steps.length === 0) {
            return { jsonrpc: "2.0", id, result: toolTextResult("At least one step is required.", true) };
          }
          const totalTimeMinutes = normalizeOptionalMinutes(args.totalTimeMinutes);
          const rawServings = typeof args.servings === "number" && Number.isFinite(args.servings)
            ? Math.floor(args.servings)
            : 4;
          if (rawServings < 1 || rawServings > 200) {
            return { jsonrpc: "2.0", id, result: toolTextResult("servings must be between 1 and 200.", true) };
          }
          const created = await backend.createRecipe({
            title,
            description: typeof args.description === "string" ? args.description.trim().slice(0, 1000) || null : null,
            notes: typeof args.notes === "string" ? args.notes.trim().slice(0, 2000) || null : null,
            servings: rawServings,
            totalTimeMinutes,
            tags: normalizeTags(args.tags),
            imageUrl,
            ingredients,
            steps,
          });
          return { jsonrpc: "2.0", id, result: toolTextResult({ created: true, recipe: created }) };
        } catch (error) {
          if (error instanceof RecipeInputError) {
            return { jsonrpc: "2.0", id, result: toolTextResult(error.message, true) };
          }
          throw error;
        }
      }

      return rpcError(id, -32602, `Unknown tool: ${toolName}`);
    } catch {
      return rpcError(id, -32603, "Internal server error.");
    }
  }

  return rpcError(id, -32601, `Method not found: ${req.method}`);
}
