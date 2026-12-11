import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const emailA = `runs_a_${stamp}@test.local`;
const emailB = `runs_b_${stamp}@test.local`;

let app: Express;
let prisma: PrismaClient;
let cookieA = "";
let cookieB = "";
let config: typeof import("../runs/demo-version").DEMO_VERSION_CONFIG;
let demoId = "";

function cookieOf(res: request.Response): string {
  const raw = res.headers["set-cookie"];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const token = list.find((item: string) => item.startsWith("token="));
  if (!token) throw new Error("未拿到 Cookie");
  return token.split(";")[0]!;
}

describeDb("S2.1 开局：POST /api/runs（契约 RunView）", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DB!;
    process.env.JWT_SECRET = "test-secret-not-for-production";

    const appMod = await import("../app");
    const dbMod = await import("../db");
    const demo = await import("../runs/demo-version");
    config = demo.DEMO_VERSION_CONFIG;
    demoId = demo.DEMO_VERSION_ID;

    app = appMod.createApp();
    prisma = dbMod.prisma;
    await prisma.$connect();

    await prisma.simVersion.upsert({
      where: { id: demoId },
      update: { status: "published", config },
      create: { id: demoId, scriptName: "演示剧本 · 消费电子", status: "published", config }
    });

    const a = await request(app).post("/api/auth/register").send({ name: "玩家A", email: emailA, password });
    cookieA = cookieOf(a);
    const b = await request(app).post("/api/auth/register").send({ name: "玩家B", email: emailB, password });
    cookieB = cookieOf(b);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("未登录：401", async () => {
    const res = await request(app).post("/api/runs").send({ versionId: demoId, roleKey: "CEO" });
    expect(res.status).toBe(401);
  });

  it("版本不存在：404", async () => {
    const res = await request(app)
      .post("/api/runs")
      .set("Cookie", cookieA)
      .send({ versionId: "no-such-version", roleKey: "CEO" });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("VERSION_NOT_FOUND");
  });

  it("角色不在剧本里：400", async () => {
    const res = await request(app).post("/api/runs").set("Cookie", cookieA).send({ versionId: demoId, roleKey: "INTERN" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_ROLE");
  });

  it("开局 201：RunView 字段、时钟、双层状态完全符合契约", async () => {
    const res = await request(app).post("/api/runs").set("Cookie", cookieA).send({ versionId: demoId, roleKey: "CEO" });

    expect(res.status).toBe(201);
    expect(Object.keys(res.body).sort()).toEqual(
      ["clock", "clockConfig", "roleKey", "runId", "state", "status", "versionId"].sort()
    );
    expect(res.body.runId).toBeTruthy();
    expect(res.body.versionId).toBe(demoId);
    expect(res.body.roleKey).toBe("CEO");
    expect(res.body.status).toBe("active");
    expect(res.body.clockConfig).toEqual(config.clock);
    expect(res.body.clock.quarter).toBe(1);
    expect(res.body.clock.tick).toBe(0);
    expect(res.body.clock.nextTickAtMs).toBe(config.clock.tickSeconds * 1000);
    expect(res.body.clock.quarterEndsAtMs).toBe(config.clock.ticksPerQuarter * config.clock.tickSeconds * 1000);
    expect(res.body.state.org).toEqual(config.initialState.org);
    expect(res.body.state.business.BudgetPool).toBe(1000);
    expect(res.body.state.business.DeliveryEff).toBeCloseTo(0.8968, 3);

    const orgValues = Object.values(res.body.state.org as Record<string, number>);
    expect(orgValues.length).toBeGreaterThan(0);
    for (const value of orgValues) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }

    const stored = await prisma.run.findUnique({ where: { id: res.body.runId } });
    expect(stored).toBeTruthy();
    expect(stored!.roleKey).toBe("CEO");
    expect(stored!.seed).toMatch(/^-?[0-9]{1,19}$/);
    expect(stored!.versionId).toBe(demoId);
  });

  it("同一用户开两局：runId 不同、互不影响", async () => {
    const first = await request(app).post("/api/runs").set("Cookie", cookieA).send({ versionId: demoId, roleKey: "CMO" });
    const second = await request(app).post("/api/runs").set("Cookie", cookieA).send({ versionId: demoId, roleKey: "CMO" });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(first.body.runId).not.toBe(second.body.runId);
  });

  it("GET /api/runs/:id 读回同一局；别人的局 404", async () => {
    const created = await request(app).post("/api/runs").set("Cookie", cookieA).send({ versionId: demoId, roleKey: "COO" });
    const read = await request(app).get(`/api/runs/${created.body.runId}`).set("Cookie", cookieA);
    expect(read.status).toBe(200);
    expect(read.body.runId).toBe(created.body.runId);
    expect(read.body.state).toEqual(created.body.state);
    expect(read.body.roleKey).toBe(created.body.roleKey);

    const other = await request(app).get(`/api/runs/${created.body.runId}`).set("Cookie", cookieB);
    expect(other.status).toBe(404);
  });
});