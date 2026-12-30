# Build từ thư mục gốc của repo: docker build -f backend/Dockerfile .
FROM node:24-bookworm-slim AS base

RUN apt-get update && apt-get install -y openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN corepack enable

WORKDIR /repo

# Yarn cần package.json của mọi workspace; schema phục vụ prisma generate khi cài gói
COPY package.json yarn.lock .yarnrc.yml ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY backend/prisma backend/prisma

FROM base AS builder

RUN yarn workspaces focus backend
COPY backend backend
RUN yarn workspace backend build

FROM base AS deps

RUN yarn workspaces focus backend --production

FROM node:24-bookworm-slim AS runner

WORKDIR /app

RUN apt-get update && apt-get install -y \
    openssl \
    ca-certificates \
    postgresql-client \
    && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production

COPY --from=deps /repo/backend/node_modules ./node_modules
COPY backend/package.json ./
COPY backend/prisma ./prisma
COPY --from=builder /repo/backend/dist ./dist
COPY backend/docker-entrypoint.sh ./
RUN sed -i 's/\r$//' docker-entrypoint.sh

EXPOSE 3000

# start-period covers migrate + cold start; failures in this window do not mark unhealthy
HEALTHCHECK --interval=15s --timeout=5s --start-period=120s --retries=5 \
  CMD node -e "require('http').get('http://127.0.0.1:3000/health',(r)=>{r.resume();r.on('end',()=>process.exit(r.statusCode===200?0:1));}).on('error',()=>process.exit(1))"

# /bin/sh avoids "no such file" when Windows CRLF breaks shebang on ./script
ENTRYPOINT ["/bin/sh", "./docker-entrypoint.sh"]
CMD ["node", "dist/src/index.js"]
