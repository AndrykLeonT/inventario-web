// No route is public by accident (HT-04.4). The guards of HT-04.3 close every route that does not say
// @Public(); this spec lists the routes that do say it, in every controller of the application, and the list
// must be exactly the one of the product. A new controller is found on its own: it is read from the files.
import { describe, expect, it } from 'vitest';
import { readRoutes } from './utils/routes.ts';

/** What a person can reach without a session. Adding a line here is a decision, not a side effect. */
const PUBLIC_ROUTES = ['GET /health', 'POST /auth/login', 'POST /auth/logout'];

describe('the routes of the API', () => {
  it('finds the controllers of the application (the check itself is not blind)', async () => {
    const routes = (await readRoutes()).map((r) => r.route);
    expect(routes).toEqual(
      expect.arrayContaining(['GET /auth/me', 'GET /health', 'POST /auth/login']),
    );
  });

  it('the only routes open without a session are the ones agreed', async () => {
    const open = (await readRoutes()).filter((r) => r.isPublic).map((r) => r.route);
    expect(open.sort()).toEqual([...PUBLIC_ROUTES].sort());
  });

  it('a public route never carries a role (it would look protected and not be)', async () => {
    for (const r of (await readRoutes()).filter((route) => route.isPublic)) {
      expect(r.roles, r.route).toBeUndefined();
    }
  });
});
