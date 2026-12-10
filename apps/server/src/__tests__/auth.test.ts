import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * S0.2 登录闭环验收测试（需要真实 PostgreSQL）。
 * 运行前设置 TEST_DATABASE_URL，例如：
 *   TEST_DATABASE_URL=postgresql://inbox:devpass@localhost:5433/inbox_dev
 * 未设置时跳过，避免在没有数据库的机器上误报。
 */
const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const email = `s02_${Date.now()}_${Math.floor(Math.random() * 1e6)}@test.local`;
const password = "Passw0rd!123";

let app: Express;
let prisma: PrismaClient;

function cookieOf(res: request.Response): string {
  const raw = res.headers["set-cookie"];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const token = list.find((c: string) => c.startsWith("token="));
  if (!token) throw new Error("未拿到登录 Cookie");
  return token.split(";")[0]!;
}

describeDb("S0.2 注册 / 登录 / 登出 / me", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DB!;
    process.env.JWT_SECRET = "test-secret-not-for-production";
    const appMod = await import("../app");
    const dbMod = await import("../db");
    app = appMod.createApp();
    prisma = dbMod.prisma;
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("注册成功：201、下发 HttpOnly Cookie、不返回密码", async () => {
    const res = await request(app).post("/api/auth/register").send({ name: "张三", email, password });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe(email);
    expect(res.body.user.name).toBe("张三");
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.user.organizationName).toBe("默认组织");
    expect(typeof res.body.user.createdAt).toBe("string");
    expect(cookieOf(res)).toMatch(/^token=/);
    const raw = String(res.headers["set-cookie"]);
    expect(raw).toContain("HttpOnly");
  });

  it("重复邮箱注册：409 EMAIL_TAKEN", async () => {
    const res = await request(app).post("/api/auth/register").send({ name: "张三", email, password });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("EMAIL_TAKEN");
  });

  it("密码在数据库里是哈希，不是明文", async () => {
    const user = await prisma.appUser.findUnique({ where: { email } });
    expect(user).toBeTruthy();
    expect(user!.passwordHash).not.toBe(password);
    expect(user!.passwordHash.startsWith("$2")).toBe(true);
  });

  it("错误密码登录：401，且不暴露账号是否存在", async () => {
    const res = await request(app).post("/api/auth/login").send({ email, password: "wrong-password" });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("正确登录：200 并下发 Cookie", async () => {
    const res = await request(app).post("/api/auth/login").send({ email, password });
    expect(res.status).toBe(200);
    expect(cookieOf(res)).toMatch(/^token=/);
  });

  it("带 Cookie 访问 /api/auth/me：200", async () => {
    const login = await request(app).post("/api/auth/login").send({ email, password });
    const res = await request(app).get("/api/auth/me").set("Cookie", cookieOf(login));
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(email);
    expect(res.body.user.organizationName).toBe("默认组织");
  });

  it("未登录访问 /api/auth/me：401", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("登出：清除 Cookie；之后不带 Cookie 访问 me 为 401", async () => {
    const login = await request(app).post("/api/auth/login").send({ email, password });
    const res = await request(app).post("/api/auth/logout").set("Cookie", cookieOf(login));
    expect(res.status).toBe(200);
    expect(String(res.headers["set-cookie"])).toContain("token=;");

    const me = await request(app).get("/api/auth/me");
    expect(me.status).toBe(401);
  });

  it("参数校验：密码太短返回 400", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ name: "李四", email: `short_${Date.now()}@test.local`, password: "123" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_INPUT");
  });
});