import { describe, it, expect } from 'vitest';
import { resolveApiConfig } from '../utils/apiBase';

describe('resolveApiConfig (Day 29 Task 57)', () => {
  it('normalizes VITE_API_BASE_URL with or without trailing slashes and /api', () => {
    expect(resolveApiConfig({ VITE_API_BASE_URL: 'https://api.ironcore.app/api/' })).toEqual({
      apiRoot: 'https://api.ironcore.app',
      apiBase: 'https://api.ironcore.app/api',
    });

    expect(resolveApiConfig({ VITE_API_BASE_URL: 'https://api.ironcore.app/' })).toEqual({
      apiRoot: 'https://api.ironcore.app',
      apiBase: 'https://api.ironcore.app/api',
    });
  });

  it('falls back cleanly to VITE_API_URL or local dev port 5000', () => {
    expect(resolveApiConfig({ VITE_API_URL: 'https://staging-api.ironcore.app/' })).toEqual({
      apiRoot: 'https://staging-api.ironcore.app',
      apiBase: 'https://staging-api.ironcore.app/api',
    });

    expect(resolveApiConfig({})).toEqual({
      apiRoot: 'http://localhost:5000',
      apiBase: 'http://localhost:5000/api',
    });
  });
});
