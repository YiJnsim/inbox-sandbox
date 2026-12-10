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
## 已实现（S0.2）

- `POST /api/auth/register` 注册（邮箱 + 密码 + 姓名，自动创建默认组织）
- `POST /api/auth/login` 登录（JWT 写入 HttpOnly Cookie，7 天）
- `POST /api/auth/logout` 登出（清除 Cookie）
- `GET /api/auth/me` 当前用户（未登录 401）
- 表：`tenant`、`app_user`（密码用 bcrypt 加盐哈希）

## 测试

```bash
# 纯单元测试（无需数据库）
pnpm test

# 认证集成测试需要真实 PostgreSQL
docker run -d --name inbox-pg-dev -e POSTGRES_USER=inbox -e POSTGRES_PASSWORD=devpass \
  -e POSTGRES_DB=inbox_dev -p 5433:5432 postgres:16
DATABASE_URL=postgresql://inbox:devpass@localhost:5433/inbox_dev \
  pnpm --filter @inbox/server exec prisma migrate deploy
TEST_DATABASE_URL=postgresql://inbox:devpass@localhost:5433/inbox_dev pnpm test
```
## 路由约定（全程遵守）

| 端 | 路径 | 说明 |
|---|---|---|
| 学生端 | `/play` | 参与者作答；收件箱在 `/play/inbox` |
| 教师端 | `/author` | 作者工作区；专家定键并入这里，不单独做端 |
| 管理端 | `/admin` | 租户 / 用户 / 内容管理（后续） |

单体部署不变：一个 Express 进程同时提供 API 与前端页面，不拆前端服务。
## 待办（挂起，不丢）

- ~~S1.1 D5 窄屏 ☰ 复核~~：已在 800px 视口截图验证通过（<1024px 左栏收起、☰ 出现），无需补做。