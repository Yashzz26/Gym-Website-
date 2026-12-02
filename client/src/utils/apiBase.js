/**
 * utils/apiBase.js — Normalized backend API URL resolution across all client services
 *
 * Supports either VITE_API_BASE_URL (expected with `/api` suffix) or
 * VITE_API_URL (backend root URL without `/api`), stripping trailing slashes
 * so staging and production deployments never fall back to localhost inconsistently.
 */

export function resolveApiConfig(env = import.meta.env) {
  const rawBase = (env?.VITE_API_BASE_URL || '').trim();
  const rawRoot = (env?.VITE_API_URL || '').trim();

  if (rawBase) {
    const cleanedBase = rawBase.replace(/\/+$/, '');
    const hasApiSuffix = cleanedBase.endsWith('/api');
    const apiRoot = hasApiSuffix ? cleanedBase.slice(0, -4) : cleanedBase;
    const apiBase = hasApiSuffix ? cleanedBase : `${cleanedBase}/api`;
    return { apiRoot, apiBase };
  }

  const normalizedRoot = (rawRoot || 'http://localhost:5000')
    .replace(/\/+$/, '')
    .replace(/\/api$/, '');

  return {
    apiRoot: normalizedRoot,
    apiBase: `${normalizedRoot}/api`,
  };
}

const { apiRoot, apiBase } = resolveApiConfig();

export const API_ROOT = apiRoot;
export const API_BASE = apiBase;
