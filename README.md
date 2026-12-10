# inbox-sandbox · 收件箱式商业决策沙盘

单体架构（App + PostgreSQL + Caddy），pnpm monorepo。

## 目录

```
apps/web      React 18 + Vite + TS + Tailwind
apps/server   Node 20 + Express + TS + Prisma
contracts/    契约（宪法），改动需评审
infra/        Docker Compose / Caddyfile / Dockerfile
content/      事件库与剧本（后续）
docs/         项目文档（后续）
tests/        跨端测试（后续）
```

## 本地开发（S0.1）

```bash
pnpm install
pnpm test        # 验收测试
pnpm build       # 构建 web + server
pnpm --filter @inbox/server start
# 打开 http://localhost:3000
```

## 部署

见 `infra/docker-compose.yml`，在服务器上：

```bash
cd infra
cp .env.example .env   # 填 SITE_ADDRESS / 密码 / JWT_SECRET
docker compose up -d --build
```

无域名阶段 `SITE_ADDRESS=:80`，用 IP 访问；域名解析后改成域名并重启 caddy 即自动 HTTPS。
