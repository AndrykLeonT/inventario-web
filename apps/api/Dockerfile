# API image (HT-13). Build context: the repository root.
#   docker build -f apps/api/Dockerfile .
FROM node:24-alpine AS base
RUN npm install --global pnpm@12.4.2
WORKDIR /repo

# --- Build: dependencies, Prisma client, compilation and production package
FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @inventario/api...
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
# `build` compiles packages/shared first: the API imports it from its dist/ (HT-23).
RUN pnpm --filter @inventario/api build \
 && pnpm --filter @inventario/api deploy --prod /output

# --- Final image: only what is needed, without root. db/ goes along because scripts/create-db.ts
# reads it (the /repo/apps/api + /repo/db layout mimics the repository's).
FROM node:24-alpine AS final
ENV NODE_ENV=production
WORKDIR /repo/apps/api
COPY --from=build --chown=node:node /output ./
COPY --chown=node:node db /repo/db
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
