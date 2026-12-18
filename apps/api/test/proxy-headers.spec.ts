// The security headers of the proxy (HT-24, D-107). The proxy is nginx, which these tests do not start: the template
// is read, so that a header that someone removes by mistake makes this fail. The real answers are checked with
// `curl -I` in Docker when the task is closed.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const template = readFileSync(
  path.resolve(import.meta.dirname, '../../../proxy/templates/inventory.conf.template'),
  'utf8',
);
/** `add_header <name> "<value>" always;` as the template writes them. */
const headers = new Map(
  [...template.matchAll(/^\s*add_header\s+(\S+)\s+"([^"]*)"\s*(always)?\s*;/gm)].map((m) => [
    m[1]!.toLowerCase(),
    { value: m[2]!, always: m[3] === 'always' },
  ]),
);

describe('the headers of the proxy', () => {
  it.each([
    ['strict-transport-security', /^max-age=\d{7,}/],
    ['x-content-type-options', /^nosniff$/],
    ['x-frame-options', /^DENY$/],
    ['referrer-policy', /^same-origin$/],
    ['permissions-policy', /camera=\(\).*microphone=\(\).*geolocation=\(\)/],
    ['cross-origin-opener-policy', /^same-origin$/],
    ['cross-origin-resource-policy', /^same-origin$/],
  ])('sends %s, also on the errors', (name, value) => {
    const header = headers.get(name);
    expect(header, name).toBeDefined();
    expect(header!.value).toMatch(value);
    expect(header!.always).toBe(true);
  });

  it('puts them where both the web and the API get them: in the server, not in one location', () => {
    const server = template.slice(template.indexOf('listen 443')).toLowerCase();
    const firstLocation = server.indexOf('location ');
    for (const name of headers.keys()) {
      expect(server.indexOf(name), name).toBeGreaterThan(-1);
      expect(server.indexOf(name), name).toBeLessThan(firstLocation);
    }
    // a location with its own add_header would drop the ones of the server
    expect(server.slice(firstLocation)).not.toMatch(/add_header/);
  });

  it('does not repeat what the applications say about themselves', () => {
    expect(template).toMatch(/proxy_hide_header\s+X-Powered-By\s*;/);
  });

  it('does not make the content policy here: SvelteKit does, with a nonce per page', () => {
    expect(headers.has('content-security-policy')).toBe(false);
  });
});
