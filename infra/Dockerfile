# 单体镜像：构建 web + server，运行一个 Express 进程（含静态页面）

FROM node:20-slim AS build
WORKDIR /app
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g pnpm@10

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json ./apps/web/package.json
COPY apps/server/package.json ./apps/server/package.json
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm --filter @inbox/server prisma:generate \
 && pnpm --filter @inbox/web build \
 && pnpm --filter @inbox/server build

FROM node:20-slim AS runtime
# 工作目录放在 server 包内：prisma CLI 能直接找到 ./prisma/schema.prisma
WORKDIR /app/apps/server
ENV NODE_ENV=production
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

COPY --from=build /app /app

EXPOSE 3000
CMD ["node", "dist/main.js"]