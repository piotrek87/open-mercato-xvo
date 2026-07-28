FROM node:24-alpine AS builder

ENV NEXT_TELEMETRY_DISABLED=1 \
    PATH=/app/node_modules/.bin:$PATH
ARG OPEN_MERCATO_DOCKER_REGISTRY_HOST=host.docker.internal

WORKDIR /app

RUN apk add --no-cache python3 make g++ ca-certificates openssl
RUN corepack enable && corepack prepare yarn@4.12.0 --activate

COPY package.json yarn.lock .yarnrc.yml ./
RUN if grep -Eq 'http://(localhost|127\\.0\\.0\\.1):' .yarnrc.yml; then \
      sed \
        -e "s#http://localhost:#http://${OPEN_MERCATO_DOCKER_REGISTRY_HOST}:#g" \
        -e "s#http://127.0.0.1:#http://${OPEN_MERCATO_DOCKER_REGISTRY_HOST}:#g" \
        .yarnrc.yml > .yarnrc.yml.container; \
      if ! grep -Eq '^checksumBehavior:' .yarnrc.yml.container; then \
        printf '\nchecksumBehavior: update\n' >> .yarnrc.yml.container; \
      fi; \
      mv .yarnrc.yml.container .yarnrc.yml; \
    fi
RUN yarn install

COPY . .
RUN yarn generate
# Heap for `next build`. The TypeScript validation pass (a separate build worker
# that inherits NODE_OPTIONS) needs more than 4 GB on this tree: 0.6.6 plus nine
# entries in `transpilePackages` push the type graph past that limit, and the
# worker dies with "Ineffective mark-compacts near heap limit" AFTER Next has
# already compiled successfully. Overridable so a memory-tight host can dial it
# down (or trade the typecheck away) without editing this file:
#   docker compose -f docker-compose.fullapp.yml build --build-arg NODE_BUILD_HEAP=6144 app
ARG NODE_BUILD_HEAP=8192
RUN NODE_ENV=production NODE_OPTIONS="--max-old-space-size=${NODE_BUILD_HEAP}" yarn build

FROM node:24-alpine AS dev

ENV NODE_ENV=development \
    NEXT_TELEMETRY_DISABLED=1 \
    PATH=/app/node_modules/.bin:$PATH
ARG OPEN_MERCATO_DOCKER_REGISTRY_HOST=host.docker.internal

WORKDIR /app

RUN apk add --no-cache python3 make g++ ca-certificates openssl
RUN corepack enable && corepack prepare yarn@4.12.0 --activate

COPY package.json yarn.lock .yarnrc.yml ./
RUN if grep -Eq 'http://(localhost|127\\.0\\.0\\.1):' .yarnrc.yml; then \
      sed \
        -e "s#http://localhost:#http://${OPEN_MERCATO_DOCKER_REGISTRY_HOST}:#g" \
        -e "s#http://127.0.0.1:#http://${OPEN_MERCATO_DOCKER_REGISTRY_HOST}:#g" \
        .yarnrc.yml > .yarnrc.yml.container; \
      if ! grep -Eq '^checksumBehavior:' .yarnrc.yml.container; then \
        printf '\nchecksumBehavior: update\n' >> .yarnrc.yml.container; \
      fi; \
      mv .yarnrc.yml.container .yarnrc.yml; \
    fi
RUN yarn install

COPY . .

COPY docker/scripts/dev-entrypoint.sh /app/docker/scripts/dev-entrypoint.sh
COPY docker/scripts/init-or-migrate.sh /app/docker/scripts/init-or-migrate.sh
RUN chmod +x /app/docker/scripts/dev-entrypoint.sh
RUN chmod +x /app/docker/scripts/init-or-migrate.sh

EXPOSE 3000
CMD ["/bin/sh", "/app/docker/scripts/dev-entrypoint.sh"]

FROM node:24-alpine AS runner

ARG CONTAINER_PORT=3000
ARG OPEN_MERCATO_DOCKER_REGISTRY_HOST=host.docker.internal

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PATH=/app/node_modules/.bin:$PATH \
    PORT=${CONTAINER_PORT}

WORKDIR /app

RUN apk add --no-cache ca-certificates openssl
RUN corepack enable && corepack prepare yarn@4.12.0 --activate

# Create the runtime user BEFORE the COPYs so each one can land with the right
# ownership via `--chown`, instead of a `RUN chown -R omuser:omuser /app` afterwards.
# That single recursive chown was 2235 s of a 3488 s image build (~37 of 58 min) on the
# beta host: it rewrote ownership across the whole ~5 GB tree, and on overlayfs every
# chown forces a copy-up of the file into the upper layer — so it also duplicated those
# bytes in the final image. `--chown` sets ownership as part of the copy, for free.
RUN adduser -D -u 1001 omuser

COPY --chown=omuser:omuser package.json yarn.lock .yarnrc.yml ./
RUN if grep -Eq 'http://(localhost|127\\.0\\.0\\.1):' .yarnrc.yml; then \
      sed \
        -e "s#http://localhost:#http://${OPEN_MERCATO_DOCKER_REGISTRY_HOST}:#g" \
        -e "s#http://127.0.0.1:#http://${OPEN_MERCATO_DOCKER_REGISTRY_HOST}:#g" \
        .yarnrc.yml > .yarnrc.yml.container; \
      if ! grep -Eq '^checksumBehavior:' .yarnrc.yml.container; then \
        printf '\nchecksumBehavior: update\n' >> .yarnrc.yml.container; \
      fi; \
      mv .yarnrc.yml.container .yarnrc.yml; \
    fi
RUN yarn workspaces focus --all --production

# `node_modules` stays root-owned on purpose — it is the bulk of the tree and the whole
# point of this change. The app only READS it at runtime and the install leaves
# world-readable 0755/0644, so running as omuser is unaffected. What must stay writable is
# /app itself and Yarn's state dir, so `yarn start` can touch install-state.
# Known consequence: the emergency `yarn install` fallback in init-or-migrate.sh (it fires
# only when the Open Mercato CLI is missing) can no longer write into node_modules. In this
# image the CLI is a production dependency, so that path already means a broken build.
RUN chown omuser:omuser /app \
 && if [ -d /app/.yarn ]; then chown -R omuser:omuser /app/.yarn; fi

COPY --from=builder --chown=omuser:omuser /app/.mercato/next ./.mercato/next
COPY --from=builder --chown=omuser:omuser /app/public ./public
COPY --from=builder --chown=omuser:omuser /app/src ./src
COPY --from=builder --chown=omuser:omuser /app/types ./types
COPY --from=builder --chown=omuser:omuser /app/.mercato ./.mercato
COPY --from=builder --chown=omuser:omuser /app/next.config.ts ./next.config.ts
COPY --from=builder --chown=omuser:omuser /app/postcss.config.mjs ./postcss.config.mjs
COPY --from=builder --chown=omuser:omuser /app/components.json ./components.json
COPY --from=builder --chown=omuser:omuser /app/tsconfig.json ./tsconfig.json
COPY --from=builder --chown=omuser:omuser /app/scripts ./scripts
COPY --chown=omuser:omuser docker/scripts/init-or-migrate.sh /app/docker/scripts/init-or-migrate.sh
RUN chmod +x /app/docker/scripts/init-or-migrate.sh

USER omuser

EXPOSE ${CONTAINER_PORT}
CMD ["yarn", "start"]
