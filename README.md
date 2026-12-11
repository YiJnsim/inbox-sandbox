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
## 进度快照（M3 完成）

| 里程碑 | 状态 | 说明 |
|---|---|---|
| M1 学生端骨架 | ✅ | 登录/注册、工作台、对局页、窄屏折叠 |
| M2 单机剧本闭环 | ✅ | 开局、三事件投递、作答与键表分、状态面板、时间档、报告契约 |
| M3 对局引擎 | ✅ | 服务端时钟/tick、市场与耦合、事件引擎、分支触发、季度危机、过期低分、确定性种子与复盘 |
| M4 模块配置 | ⏳ 下一步 | 4 模块可插拔 + FIN 预留 |

已实现的关键能力：

- 账号：注册 / 登录 / 登出 / 当前用户（JWT HttpOnly Cookie）
- 对局：`POST /api/runs` 开局；服务端时钟推进；季末结算；结束态锁定
- 收件箱：事件按计划时刻投递（0/15/30 秒）、分支后续（20/40 秒）、每季危机弹窗
- 作答：`delivery_id` + `Idempotency-Key`、键表计分、时间档计分、原子预算、序列化并发
- 状态：业务 + 组织双层状态，决策落快照
- 复盘：`POST /api/runs/:runId/replay` 用冻结开局上下文同种子重开（不复制作答）
- 演示剧本：`demo-v2`（冻结发布，种子只创建不修改）

后端 97 条、前端 22 条自动化测试。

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
| 学生端 | `/play` | 工作台 / 开局 / 对局 / 收件箱 / 报告 |
| 教师端 | `/author` | 作者工作区；专家定键并入这里，不单独做端 |
| 管理端 | `/admin` | 租户 / 用户 / 内容管理（后续） |

单体部署不变：一个 Express 进程同时提供 API 与前端页面，不拆前端服务。
## 路由一览

| 路径 | 说明 |
|---|---|
| `/play` | 学生工作台（历史对局） |
| `/play/start` | 选角色开局 |
| `/play/runs/:runId` | 对局状态页（时钟、状态、复盘入口） |
| `/play/runs/:runId/inbox` | 收件箱与作答 |
| `/play/runs/:runId/report` | 报告（契约占位） |
| `/author`、`/admin` | 教师端 / 管理端（后续） |

## 待办（挂起，不丢）

- ~~S1.1 D5 窄屏 ☰ 复核~~：已在 800px 视口截图验证通过（<1024px 左栏收起、☰ 出现），无需补做。
- 管理学科 SME 仍未指派（S7 内容校准前必须到位）。