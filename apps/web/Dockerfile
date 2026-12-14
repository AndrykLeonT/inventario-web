# Web image (HT-13). Build context: the repository root.
#   docker build -f apps/web/Dockerfile .
FROM node:24-alpine AS base
RUN npm install --global pnpm@12.4.2
WORKDIR /repo

# --- Build
FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @inventario/web...
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web
# The build compiles packages/shared first (menu and roles), which the web bundles.
RUN pnpm --filter @inventario/web build

# --- Final image: the adapter-node server already comes bundled in build/.
FROM node:24-alpine AS final
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    PROTOCOL_HEADER=x-forwarded-proto \
    HOST_HEADER=x-forwarded-host
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/build ./build
COPY --from=build --chown=node:node /repo/apps/web/package.json ./package.json
USER node
EXPOSE 3000
CMD ["node", "build"]
