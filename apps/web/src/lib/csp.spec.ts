import { describe, expect, it } from 'vitest';
import { CSP_DIRECTIVES } from './csp.ts';

describe('CSP_DIRECTIVES', () => {
  it('allows scripts only from this site: never inline or from a text', () => {
    expect(CSP_DIRECTIVES['script-src']).toEqual(['self']);
    const text = JSON.stringify(CSP_DIRECTIVES);
    expect(text).not.toContain('unsafe-eval');
    expect(text).not.toMatch(/https?:|\*/);
  });

  it('the only inline thing it allows is style', () => {
    const inline = Object.entries(CSP_DIRECTIVES)
      .filter(([, values]) => (values as string[]).includes('unsafe-inline'))
      .map(([name]) => name);
    expect(inline).toEqual(['style-src']);
  });

  it('nobody can put the site in a frame, a plugin or another base, and forms go to this site', () => {
    expect(CSP_DIRECTIVES['frame-ancestors']).toEqual(['none']);
    expect(CSP_DIRECTIVES['object-src']).toEqual(['none']);
    expect(CSP_DIRECTIVES['base-uri']).toEqual(['self']);
    expect(CSP_DIRECTIVES['form-action']).toEqual(['self']);
  });

  it('the page asks for data only from its own site', () => {
    expect(CSP_DIRECTIVES['connect-src']).toEqual(['self']);
    expect(CSP_DIRECTIVES['default-src']).toEqual(['self']);
  });
});
