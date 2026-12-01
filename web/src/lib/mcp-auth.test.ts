import { describe, expect, test } from "bun:test";
import { generateKeyPair, SignJWT } from "jose";
import {
  buildMcpUnauthorizedHeaders,
  buildProtectedResourceMetadata,
  extractBearerToken,
  getMcpOAuthConfig,
  isAllowedMcpOrigin,
  verifyWorkosMcpJwt,
  type McpOAuthConfig,
} from "./mcp-auth";

const TEST_CONFIG: McpOAuthConfig = {
  authkitDomain: "https://picknic-test.authkit.app",
  resourceUrl: "https://picknic.example.com/api/mcp",
  metadataUrl: "https://picknic.example.com/.well-known/oauth-protected-resource/api/mcp",
};

describe("WorkOS MCP OAuth (CIMD/DCR) authentication", () => {
  test("derives MCP resource and metadata URLs from NEXT_PUBLIC_WORKOS_REDIRECT_URI", () => {
    const config = getMcpOAuthConfig({
      WORKOS_AUTHKIT_DOMAIN: "https://picknic-test.authkit.app/",
      NEXT_PUBLIC_WORKOS_REDIRECT_URI: "https://picknic.example.com/callback",
    });

    expect(config).toEqual(TEST_CONFIG);
    expect(buildProtectedResourceMetadata(config!)).toEqual({
      resource: "https://picknic.example.com/api/mcp",
      authorization_servers: ["https://picknic-test.authkit.app"],
      scopes_supported: ["openid", "profile", "email"],
      bearer_methods_supported: ["header"],
    });
    expect(buildMcpUnauthorizedHeaders(config)).toEqual({
      "Cache-Control": "no-store",
      "WWW-Authenticate": 'Bearer resource_metadata="https://picknic.example.com/.well-known/oauth-protected-resource/api/mcp"',
    });
  });

  test("returns null config when WORKOS_AUTHKIT_DOMAIN is unset", () => {
    expect(getMcpOAuthConfig({ NEXT_PUBLIC_WORKOS_REDIRECT_URI: "http://localhost:5333/callback" })).toBeNull();
  });

  test("rejects plain HTTP AuthKit issuer domains while allowing local HTTP resource URLs", () => {
    expect(
      getMcpOAuthConfig({
        WORKOS_AUTHKIT_DOMAIN: "http://insecure.authkit.app",
        NEXT_PUBLIC_WORKOS_REDIRECT_URI: "http://127.0.0.1:3000/callback",
      }),
    ).toBeNull();
    expect(
      getMcpOAuthConfig({
        WORKOS_AUTHKIT_DOMAIN: "https://secure.authkit.app",
        NEXT_PUBLIC_WORKOS_REDIRECT_URI: "http://127.0.0.1:3000/callback",
      }),
    ).toEqual({
      authkitDomain: "https://secure.authkit.app",
      resourceUrl: "http://127.0.0.1:3000/api/mcp",
      metadataUrl: "http://127.0.0.1:3000/.well-known/oauth-protected-resource/api/mcp",
    });
  });

  test("extracts bearer tokens and rejects malformed or oversized headers", () => {
    expect(extractBearerToken("Bearer eyJ.abc.def")).toBe("eyJ.abc.def");
    expect(extractBearerToken("Basic abc")).toBeNull();
    expect(extractBearerToken(`Bearer ${"a".repeat(9000)}`)).toBeNull();
  });

  test("verifies valid WorkOS JWT with exact issuer and audience and rejects mismatched aud/iss/expired", async () => {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const keyResolver = async () => publicKey;

    const validJwt = await new SignJWT({ org_id: "org_123" })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(TEST_CONFIG.authkitDomain)
      .setAudience(TEST_CONFIG.resourceUrl)
      .setSubject("user_workos_42")
      .setExpirationTime("5m")
      .sign(privateKey);

    expect(await verifyWorkosMcpJwt(`Bearer ${validJwt}`, TEST_CONFIG, keyResolver)).toEqual({
      workosUserId: "user_workos_42",
      organizationId: "org_123",
    });

    const wrongAudJwt = await new SignJWT({})
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(TEST_CONFIG.authkitDomain)
      .setAudience("https://other.example.com/api/mcp")
      .setSubject("user_workos_42")
      .setExpirationTime("5m")
      .sign(privateKey);

    expect(await verifyWorkosMcpJwt(`Bearer ${wrongAudJwt}`, TEST_CONFIG, keyResolver)).toBeNull();

    const wrongIssJwt = await new SignJWT({})
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer("https://evil.authkit.app")
      .setAudience(TEST_CONFIG.resourceUrl)
      .setSubject("user_workos_42")
      .setExpirationTime("5m")
      .sign(privateKey);

    expect(await verifyWorkosMcpJwt(`Bearer ${wrongIssJwt}`, TEST_CONFIG, keyResolver)).toBeNull();

    const expiredJwt = await new SignJWT({})
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(TEST_CONFIG.authkitDomain)
      .setAudience(TEST_CONFIG.resourceUrl)
      .setSubject("user_workos_42")
      .setExpirationTime("-1m")
      .sign(privateKey);

    expect(await verifyWorkosMcpJwt(`Bearer ${expiredJwt}`, TEST_CONFIG, keyResolver)).toBeNull();

    const jwtWithoutExpiry = await new SignJWT({})
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(TEST_CONFIG.authkitDomain)
      .setAudience(TEST_CONFIG.resourceUrl)
      .setSubject("user_workos_42")
      .sign(privateKey);

    expect(await verifyWorkosMcpJwt(`Bearer ${jwtWithoutExpiry}`, TEST_CONFIG, keyResolver)).toBeNull();
  });

  test("validates Origin headers per MCP Streamable HTTP transport security", () => {
    expect(isAllowedMcpOrigin(null, TEST_CONFIG)).toBe(true);
    expect(isAllowedMcpOrigin(undefined, TEST_CONFIG)).toBe(true);
    expect(isAllowedMcpOrigin("", TEST_CONFIG)).toBe(false);
    expect(isAllowedMcpOrigin("https://picknic.example.com", TEST_CONFIG)).toBe(true);
    expect(isAllowedMcpOrigin("https://picknic.example.com/", TEST_CONFIG)).toBe(false);
    expect(isAllowedMcpOrigin("https://picknic.example.com/path", TEST_CONFIG)).toBe(false);
    expect(isAllowedMcpOrigin("https://evil.example", TEST_CONFIG)).toBe(false);
    expect(isAllowedMcpOrigin("not-a-url", TEST_CONFIG)).toBe(false);
  });
});
