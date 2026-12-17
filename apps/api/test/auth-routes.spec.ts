// No route is public by accident (HT-04.4). The guards of HT-04.3 close every route that does not say
// @Public(); this spec lists the routes that do say it, in every controller of the application, and the list
// must be exactly the one of the product. A new controller is found on its own: it is read from the files.
import 'reflect-metadata';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { describe, expect, it } from 'vitest';
import { IS_PUBLIC, ROLES_KEY } from '../src/auth/decorators.js';

const SRC = path.resolve(import.meta.dirname, '../src');

/** What a person can reach without a session. Adding a line here is a decision, not a side effect. */
const PUBLIC_ROUTES = ['GET /health', 'POST /auth/login', 'POST /auth/logout'];

interface Route {
  route: string;
  isPublic: boolean;
  roles: unknown;
}

async function readRoutes(): Promise<Route[]> {
  const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.controller.ts'))
    .map((file) => path.join(SRC, file));
  const routes: Route[] = [];
  for (const file of files) {
    const module = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<
      string,
      unknown
    >;
    for (const value of Object.values(module)) {
      if (typeof value !== 'function') continue;
      const controllerPath = Reflect.getMetadata(PATH_METADATA, value) as string | undefined;
      if (controllerPath === undefined) continue; // not a controller
      for (const name of Object.getOwnPropertyNames(value.prototype)) {
        const handler = value.prototype[name] as object;
        const method = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
        if (method === undefined) continue; // not a route
        const own = Reflect.getMetadata(PATH_METADATA, handler) as string;
        const url = `/${[controllerPath, own === '/' ? '' : own].join('/')}`.replace(/\/+/g, '/');
        routes.push({
          route: `${RequestMethod[method]} ${url.replace(/\/$/, '') || '/'}`,
          isPublic: Boolean(
            Reflect.getMetadata(IS_PUBLIC, handler) || Reflect.getMetadata(IS_PUBLIC, value),
          ),
          roles: Reflect.getMetadata(ROLES_KEY, handler) ?? Reflect.getMetadata(ROLES_KEY, value),
        });
      }
    }
  }
  return routes;
}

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
