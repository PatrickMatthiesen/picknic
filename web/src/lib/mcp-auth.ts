import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

const MAX_BEARER_TOKEN_LENGTH = 8192;

export type McpOAuthConfig = {
  authkitDomain: string;
  resourceUrl: string;
  metadataUrl: string;
};

export type VerifiedMcpClaims = {
  workosUserId: string;
  organizationId?: string;
};

function stripTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, "");
}

function parseHttpOrigin(rawUrl: string | undefined): string | null {
  if (!rawUrl?.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getMcpOAuthConfig(env: Record<string, string | undefined> = process.env): McpOAuthConfig | null {
  const rawDomain = env.WORKOS_AUTHKIT_DOMAIN?.trim();
  if (!rawDomain) return null;

  let authkitDomain: string;
  try {
    const parsed = new URL(rawDomain);
    if (parsed.protocol !== "https:") return null;
    authkitDomain = stripTrailingSlashes(`${parsed.origin}${parsed.pathname}`);
  } catch {
    return null;
  }

  const explicitResource = env.MCP_RESOURCE_URL?.trim();
  let resourceUrl: string | null = null;
  let origin: string | null = null;

  if (explicitResource) {
    try {
      const parsed = new URL(explicitResource);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        resourceUrl = stripTrailingSlashes(parsed.toString());
        origin = parsed.origin;
      }
    } catch {
      return null;
    }
  } else {
    origin = parseHttpOrigin(env.NEXT_PUBLIC_WORKOS_REDIRECT_URI);
    if (origin) {
      resourceUrl = `${origin}/api/mcp`;
    }
  }

  if (!resourceUrl || !origin) return null;

  return {
    authkitDomain,
    resourceUrl,
    metadataUrl: `${origin}/.well-known/oauth-protected-resource/api/mcp`,
  };
}

export function buildProtectedResourceMetadata(config: McpOAuthConfig) {
  return {
    resource: config.resourceUrl,
    authorization_servers: [config.authkitDomain],
    scopes_supported: ["openid", "profile", "email"],
    bearer_methods_supported: ["header"],
  };
}

export function isAllowedMcpOrigin(originHeader: string | null | undefined, config: McpOAuthConfig): boolean {
  if (originHeader == null) return true;
  const trimmed = originHeader.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    const expectedOrigin = new URL(config.resourceUrl).origin;
    return trimmed === parsed.origin && parsed.origin === expectedOrigin;
  } catch {
    return false;
  }
}

export function buildMcpUnauthorizedHeaders(config: McpOAuthConfig | null): Record<string, string> {
  return {
    "Cache-Control": "no-store",
    "WWW-Authenticate": config
      ? `Bearer resource_metadata="${config.metadataUrl}"`
      : "Bearer",
  };
}

export function extractBearerToken(authorizationHeader: string | null | undefined): string | null {
  if (!authorizationHeader) return null;
  const match = authorizationHeader.match(/^Bearer\s+(\S+)$/i);
  const candidate = match?.[1]?.trim();
  if (!candidate || candidate.length > MAX_BEARER_TOKEN_LENGTH) return null;
  return candidate;
}

const jwksCache = new Map<string, JWTVerifyGetKey>();

function getRemoteJwks(authkitDomain: string): JWTVerifyGetKey {
  let jwks = jwksCache.get(authkitDomain);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${authkitDomain}/oauth2/jwks`));
    jwksCache.set(authkitDomain, jwks);
  }
  return jwks;
}

export async function verifyWorkosMcpJwt(
  authorizationHeader: string | null | undefined,
  config: McpOAuthConfig,
  keyResolver?: JWTVerifyGetKey,
): Promise<VerifiedMcpClaims | null> {
  const token = extractBearerToken(authorizationHeader);
  if (!token) return null;

  try {
    const getKey = keyResolver ?? getRemoteJwks(config.authkitDomain);
    const { payload } = await jwtVerify(token, getKey, {
      issuer: config.authkitDomain,
      audience: config.resourceUrl,
      requiredClaims: ["exp", "sub"],
    });

    const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
    if (!sub) return null;

    const orgId = typeof payload.org_id === "string" && payload.org_id.trim()
      ? payload.org_id.trim()
      : undefined;

    return { workosUserId: sub, organizationId: orgId };
  } catch {
    return null;
  }
}
