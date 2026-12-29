# CurseForge API proxy

VYRE's browser UI must never receive the CurseForge API key. The GitHub repository secret `CURSEFORGE_API_KEY` is stored in GitHub Actions, but a static Vite build cannot securely use it at runtime. Do not inject it into a `VITE_*` variable or frontend bundle.

## Deploy the proxy
1. Create a Cloudflare Worker and deploy `workers/curseforge-proxy.js`.
2. Add a Worker secret named `CURSEFORGE_API_KEY` with the key from the CurseForge Developer Console.
3. Set a Worker variable `ALLOWED_ORIGIN` to the exact origin hosting VYRE (for local testing, configure an appropriate local origin).
4. Set the frontend's public `VITE_CURSEFORGE_PROXY` to the Worker base URL. This URL is not a secret.

## Supported routes
- `GET /v1/search`: forwards supported CurseForge mod search query parameters.
- `GET /v1/mods/{modId}/files`: fetches files for one mod.

The proxy only forwards allowlisted query parameters and keeps the API key server-side. Apply rate limits and review CurseForge API terms before public deployment. A configured GitHub Actions secret does not automatically deploy or configure this Worker.
