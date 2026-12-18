// Reads the routes of every controller of the application, from the files and their metadata, so that a new
// controller is found on its own (HT-04.4, HT-24). The specs that must not trust a list written by hand use it.
import 'reflect-metadata';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { IS_PUBLIC, ROLES_KEY } from '../../src/auth/decorators.js';

const SRC = path.resolve(import.meta.dirname, '../../src');

export interface Route {
  /** `POST /usuarios`: method and path under /api, as the specs list them. */
  route: string;
  method: string;
  /** The path under /api, with the parameters as they are written (`/usuarios/:id`). */
  url: string;
  isPublic: boolean;
  roles: unknown;
}

export async function readRoutes(): Promise<Route[]> {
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
        const clean = url.replace(/\/$/, '') || '/';
        routes.push({
          route: `${RequestMethod[method]} ${clean}`,
          method: RequestMethod[method]!,
          url: clean,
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
