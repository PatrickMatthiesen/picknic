# Picknic

Picknic is a household meal-planning app for recipes, weekly meal plans, pantry inventory, and generated shopping lists. The development environment is orchestrated by Aspire and runs the Next.js app with PostgreSQL.

## Development Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) or another running Docker-compatible engine
- [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0)
- [Bun 1.4.5](https://bun.sh/)
- [Node.js 22.11 or newer](https://nodejs.org/) for the pinned WorkOS CLI
- The Aspire CLI using the daily package feed.
- Network access to WorkOS for local authentication

## First-time setup

Install the web dependencies from the repository root:

```sh
bun install --cwd web --frozen-lockfile
```

Then provision or connect a WorkOS staging/unclaimed environment once with the pinned CLI:

```sh
bun run --cwd web workos install --install-dir . --redirect-uri http://localhost:5333/callback --homepage-url http://localhost:5333 --no-branch --no-commit
bun run --cwd web workos doctor --install-dir . --skip-ai
```

The installer configures `http://localhost:5333`, including the `/callback` redirect, and temporarily writes credentials to `web/.env.local`. Move those values into Aspire's parameter store, then remove the file:

```sh
aspire secret set "Parameters:workos-client-id" "<WORKOS_CLIENT_ID>"
aspire secret set "Parameters:workos-api-key" "<WORKOS_API_KEY>"
aspire secret set "Parameters:workos-cookie-password" "<WORKOS_COOKIE_PASSWORD>"
rm web/.env.local
```

The local callback parameter defaults to `http://localhost:5333/callback`. Application secrets are supplied by Aspire.

## Run the app

Start Docker first, then run:

```sh
aspire start
```

Aspire starts PostgreSQL and the web app. Open <http://localhost:5333>, sign in through AuthKit.

Stop the environment cleanly with:

```sh
aspire stop
```

PostgreSQL uses the named Docker volume `picknic-postgres`, so stopping Aspire does not delete development data.

## Planning and shopping

Use **Shop this week** in the planner to open the selected week’s shopping list. Each
planned meal has a servings control; changes update Cook mode and are included the next
time you refresh groceries. A notice appears when the plan differs from the last generated
list. Refresh keeps matching items’ checked/skipped status and manual additions. Existing
lists prompt for one refresh after upgrading to establish their plan history.

## Optional AI recipe import

Open **Photo inbox** in Recipes to take or select up to four photos of one recipe.
Picknic stores the source photos in your private inbox and sends them to the configured
AI model for extraction. Review the draft and any flagged details before saving it as a
recipe. Removing a capture deletes its source photos and keeps any recipe you saved from it.

AI-assisted recipe parsing uses the `ai-proxy` CLIProxyAPI resource in Aspire. Picknic
uses the provider-neutral `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL` settings and defaults
to `gpt-5.6-luna`.

Sign in to Codex once with device authentication. Aspire does not need to be running for
this command. The config bind mount supplies CLIProxyAPI's required configuration, while
the named Docker volume preserves the OAuth credentials across Aspire restarts:

```powershell
docker run --rm -it `
  -v picknic-cliproxy-auth:/root/.cli-proxy-api `
  --mount "type=bind,source=$PWD\apphost\cliproxyapi\config.yaml,target=/CLIProxyAPI/config.yaml,readonly" `
  eceasy/cli-proxy-api:v7.2.97 `
  ./CLIProxyAPI --codex-device-login
```

The internal proxy API key defaults to `picknic-local-ai`; it is not an OpenAI credential.
`Parameters:ai-model` sets the default model (`gpt-5.6-luna`).
`Parameters:ai-allowed-models` is a comma-separated list of additional approved models;
the default is always approved. Picknic intersects this list with the provider's `/v1/models`
catalog and offers those choices in the recipe editor. Both the UI and the parse endpoint
use the same policy. Unavailable models and catalog failures stop import; they never cause
an automatic switch to a different model. Keep expensive models out of the allowlist unless
you intend to pay for their use.

Imports are limited to 50,000 input characters and 8,192 completion tokens, with a 60-second
provider timeout and no automatic retries. These bound an individual request, not total
spending; provider billing or subscription quotas still apply. Photo extraction uses the
configured default model, which must accept image inputs.

## Validate changes

Run the repository checks from the root:

```sh
bun run check
```

The local check includes the high-severity dependency audit. CI performs a frozen Bun install, Prisma generation and schema validation, typechecking, tests, linting, a production build, and a high-severity dependency audit. In that same job, it installs the dev-channel Aspire CLI, starts the file-based AppHost in isolation, waits for an Aspire-provisioned PostgreSQL database and the web app, verifies migrations against that database, runs PostgreSQL integration tests for planning, shopping refresh, and recipe privacy, checks the live public and unauthorized API behavior, and then stops Aspire. Required CI checks do not receive real WorkOS or AI provider credentials; a real WorkOS sign-in remains an optional staging smoke test.

## Deployment

Run **Deploy Picknic** manually from GitHub Actions to publish the Aspire Docker Compose model and deploy it to the Docker host through a temporary Tailscale SSH context. The deployment runs Prisma migrations as a one-shot service before starting the web service, preserves PostgreSQL data in the `picknic-postgres` volume, and exposes Picknic on host port `5333` for the reverse proxy.

Create a GitHub environment named `Production` with these secrets:

- `SSH_HOST` and `SSH_USER`
- `TS_OAUTH_CLIENT_ID` and `TS_OAUTH_SECRET`
- `PICKNIC_POSTGRES_PASSWORD`
- `PICKNIC_WORKOS_CLIENT_ID`, `PICKNIC_WORKOS_API_KEY`, and `PICKNIC_WORKOS_COOKIE_PASSWORD`

Add `PICKNIC_WORKOS_REDIRECT_URI` as an environment variable containing the complete public callback URL, such as `https://picknic.example.com/callback`.

### Optional MCP OAuth (WorkOS CIMD / DCR)

Picknic exposes a Streamable HTTP MCP server at `/api/mcp` with RFC 9728 Protected Resource Metadata at `/.well-known/oauth-protected-resource/api/mcp`. To enable it:

- **Local development:** Set the Aspire secret `Parameters:workos-authkit-domain` to your WorkOS AuthKit domain (e.g. `https://<your-tenant>.authkit.app`).
- **Production:** Set the `PICKNIC_WORKOS_AUTHKIT_DOMAIN` environment variable in the `Production` GitHub environment.
- **WorkOS Dashboard:** Enable Dynamic Client Registration (DCR) / Client ID Metadata Documents (CIMD) for MCP and register a Resource Indicator matching `<public-origin>/api/mcp` (or `http://localhost:5333/api/mcp` for local dev). Without `WORKOS_AUTHKIT_DOMAIN`, `/api/mcp` fails closed with `503`.

Set `PICKNIC_AI_MODEL` to override the default model and `PICKNIC_AI_ALLOWED_MODELS` to
allow additional model IDs (comma-separated). The manual deployment form also accepts
`ai_model` and `ai_allowed_models` overrides for that deployment. With no overrides, only
`gpt-5.6-luna` is enabled. The deployed `ai-proxy` uses the persistent `picknic-cliproxy-auth` Docker volume; complete its Codex device login on the Docker host before using AI recipe import. Picknic checks the proxy model catalog and only renders the import control when an approved text model is available. If the default is unavailable, the user must explicitly choose an approved alternative.

For a deployed environment, run the login inside its existing proxy container. This uses
the config baked into the deployed image and the correct Compose-managed OAuth volume:

```sh
ai_proxy_id="$(docker ps -q \
  --filter label=com.docker.compose.service=ai-proxy \
  | sed -n '1p')"
test -n "$ai_proxy_id"

docker exec -it "$ai_proxy_id" ./CLIProxyAPI --codex-device-login
docker restart "$ai_proxy_id"
```

The Docker host needs Docker 28 or newer with Compose, and the tailnet policy must allow `tag:ci` to reach it over SSH. Configure the reverse proxy to forward the public HTTPS site to `http://<docker-host>:5333`, and configure the same callback URL plus the public sign-in and logout URLs in the WorkOS environment.
Allow 17 MiB request bodies on `/api/recipes/captures` so multipart uploads can carry up to 16 MiB of photos.
