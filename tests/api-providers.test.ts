import { describe, expect, it } from 'vitest';
import { API_PROVIDERS, validateApiEndpoint } from '../lib/local-ai';

describe('API provider catalogue', () => {
  it('contains unique provider ids and secure HTTPS endpoints', () => {
    const ids = API_PROVIDERS.map(provider => provider.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const provider of API_PROVIDERS.filter(item => item.id !== 'custom')) {
      expect(new URL(provider.endpoint).protocol).toBe('https:');
      expect(provider.examples.length).toBeGreaterThan(0);
    }
  });

  it('keeps the custom provider available without a prefilled endpoint', () => {
    expect(API_PROVIDERS.find(provider => provider.id === 'custom')?.endpoint).toBe('');
  });

  it('rejects credentials and insecure API endpoints', () => {
    expect(() => validateApiEndpoint('http://api.example.com/v1')).toThrow();
    expect(() => validateApiEndpoint('https://user:pass@example.com/v1')).toThrow();
    expect(() => validateApiEndpoint('https://example.com/v1?key=secret')).toThrow();
  });
});
