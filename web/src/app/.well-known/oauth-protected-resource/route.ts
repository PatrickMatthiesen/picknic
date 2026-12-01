import { NextResponse } from "next/server";
import { buildProtectedResourceMetadata, getMcpOAuthConfig } from "@/lib/mcp-auth";

export async function GET() {
  const config = getMcpOAuthConfig();
  if (!config) {
    return NextResponse.json({ error: "MCP OAuth is not configured." }, { status: 404 });
  }

  return NextResponse.json(buildProtectedResourceMetadata(config), {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
