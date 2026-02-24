import { HarvestOptions } from '../../types';
import { logger } from '../logger';

/**
 * Simple non-cryptographic hash for safe token fingerprinting.
 * Used to debug auth issues without leaking credentials.
 */
function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash).toString(16);
}

/**
 * Normalizes DataForSEO credentials into a Basic Auth token.
 * Handles cases where 'password' is actually an already-encoded "login:password" string.
 */
export function getAuthToken(login: string, inputPassword: string): string {
  if (!login || !inputPassword) return '';

  const cleanLogin = login.trim();
  const cleanPass = inputPassword.trim();

  // Heuristic: Check if password is ALREADY the base64 encoded "login:password"
  try {
    const decoded = atob(cleanPass);
    // Must contain colon AND start with the login (case-insensitive check for safety)
    if (decoded.includes(':') && decoded.toLowerCase().startsWith(cleanLogin.toLowerCase() + ':')) {
      return cleanPass;
    }
  } catch (e) {
    // Not valid base64, proceed as raw password
  }

  // Treat as raw password
  return btoa(`${cleanLogin}:${cleanPass}`);
}

export async function postGoogleOrganicLiveAdvanced(
  options: HarvestOptions,
  query: string,
  locationCode: number = 2356, // Default India
  languageCode: string = 'en',
  depth: number = 20
) {
  const creds = options.credentials?.dataforseo;
  
  if (!creds?.login || !creds?.password) {
    throw new Error('Missing DataForSEO credentials');
  }

  // Normalize Auth
  const token = getAuthToken(creds.login, creds.password);
  
  // Safe Observability Logging
  const tokenHash = simpleHash(token);
  logger.log('INFO', `[DATAFORSEO_AUTH] user=${creds.login.toLowerCase()} tokenHash=${tokenHash} tokenLen=${token.length}`);
  logger.log('INFO', `[DATAFORSEO_HTTP] query="${query}" depth=${depth}`);

  const payload = [{
    keyword: query,
    location_code: locationCode,
    language_code: languageCode,
    depth: depth
  }];

  const response = await fetch('https://api.dataforseo.com/v3/serp/google/organic/live/advanced', {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error(`DataForSEO API Error: ${response.status} ${response.statusText}`);
  }

  return response.json();
}

/**
 * Lightweight connectivity check for DataForSEO credentials.
 * Used by UI badges to verify access without running a full harvest.
 */
export async function testDataForSeoCreds(login: string, password: string): Promise<{ ok: boolean, message?: string }> {
  try {
    const options: HarvestOptions = {
      testCase: 'CONNECTION_PROBE',
      category: 'probe',
      credentials: { dataforseo: { login, password } }
    };
    // Use a cheap query (depth 1) to verify auth
    await postGoogleOrganicLiveAdvanced(options, "site:example.com", 2356, 'en', 1);
    return { ok: true };
  } catch (e: any) {
    return { ok: false, message: e.message };
  }
}