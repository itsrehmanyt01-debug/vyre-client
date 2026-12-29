# Security requirements

- Never commit OAuth client secrets, API keys, refresh tokens, access tokens, session cookies or user credentials.
- Use OAuth flows with PKCE/device authorization where supported; do not build password collection forms for Microsoft or Ely.by.
- Store tokens using platform secure storage (Android Keystore, Windows credential protection, Linux secret service) once native adapters exist.
- Validate Modrinth metadata and required dependencies; verify SHA-512 before accepting downloaded files.
- Prevent path traversal when unpacking modpacks and archives. Reject absolute paths and parent-directory segments.
- Use HTTPS only, limit redirects, enforce download size limits, and write to temporary files before atomic replacement.
- Keep each Minecraft instance isolated and provide backup/rollback for changes.
