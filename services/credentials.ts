
import { HarvestOptions } from '../types';

/**
 * Deterministic resolution of DataForSEO credentials.
 * Resolution order: Options ONLY.
 * Env vars are strictly prohibited in providers.
 */
export function getDataForSeoCreds(options: HarvestOptions): { login: string; password: string } | null {
  const login = options.credentials?.dataforseo?.login;
  const password = options.credentials?.dataforseo?.password;

  if (login && password) {
    return { login, password };
  }
  return null;
}

/**
 * Resolves Gemini API Key.
 * Priority:
 * 1. Options (UI/Runtime)
 * 2. Process Env (Fallback)
 */
export function getGeminiApiKey(options: HarvestOptions): string | undefined {
  if (options.credentials?.gemini?.apiKey) {
    return options.credentials.gemini.apiKey;
  }
  
  // Fallback to env if available (node/build time injection)
  if (typeof process !== 'undefined' && process.env.API_KEY) {
    return process.env.API_KEY;
  }

  return undefined;
}
