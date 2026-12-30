/**
 * Public OAuth application identifiers for VYRE CLIENT.
 *
 * Client IDs are public identifiers and may be placed here.
 * NEVER put a client secret, access token, refresh token, password, or
 * private key in this file. Secrets must remain in a trusted backend/native
 * secure credential store and must never be logged or shown in the UI.
 *
 * Replace the placeholders with the IDs from the provider dashboards.
 * Authentication is not enabled by this configuration file alone.
 */

export const AUTH_CONFIG = Object.freeze({
  microsoft: Object.freeze({
    clientId: 'PASTE_MICROSOFT_CLIENT_ID_HERE',
    // Use the exact redirect URI registered for the Microsoft app.
    redirectUri: '',
  }),

  elyby: Object.freeze({
    clientId: 'PASTE_ELYBY_CLIENT_ID_HERE',
    // Use the exact redirect URI registered for the Ely.by app.
    redirectUri: '',
  }),
});

export function validatePublicAuthConfig(config = AUTH_CONFIG) {
  const providers = ['microsoft', 'elyby'];
  const result = {};

  for (const provider of providers) {
    const entry = config?.[provider];
    const clientId = typeof entry?.clientId === 'string' ? entry.clientId.trim() : '';
    const redirectUri = typeof entry?.redirectUri === 'string' ? entry.redirectUri.trim() : '';

    result[provider] = {
      configured: Boolean(clientId && !clientId.startsWith('PASTE_')),
      clientId,
      redirectUri,
    };
  }

  return result;
}
