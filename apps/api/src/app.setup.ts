import type { NestExpressApplication } from '@nestjs/platform-express';

/** The largest JSON body the API reads. The forms are small; the Excel imports (HT-12) will be uploads with their own limit. */
export const JSON_BODY_LIMIT = '64kb';

/**
 * What the application and the tests of the API share (HT-24): the same configuration, so that what is tested is what
 * runs. It does not choose the port or the logger, which are the business of `main.ts`.
 */
export function configureApp(app: NestExpressApplication): void {
  // The proxy sends /api to NestJS (D-88); the prefix avoids rewriting routes.
  app.setGlobalPrefix('api');
  // One proxy (nginx) stands in front: the address of the person is the one that nginx added, not what the person writes
  // in `X-Forwarded-For`. It is what the limit of failed sign ins counts by.
  app.set('trust proxy', 1);
  // It does not announce that it is Express.
  app.disable('x-powered-by');
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.useBodyParser('urlencoded', { limit: JSON_BODY_LIMIT, extended: false });
}
