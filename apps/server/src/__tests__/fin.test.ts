import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const email = `fin_${stamp}@test.local`;

let app: Express;
let prisma: PrismaClient;
let cookie = "";
let demoId = "";

function cookieOf(res: request.Response): string {
  const raw = res.headers["set-cookie"];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const token = list.find((item: string) => item.startsWith("token="));
  if (!token) throw new Error("未拿到 Cookie");
  return token.split(";")[0]!;
}

describeDb("S4.2 FIN 预留接口：只挂元数据，不实例化", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DB!;
    process.env.JWT_SECRET = "test-secret-not-for-production";

    const appMod = await import("../app");
    const dbMod = await import("../db");
    const demo = await import("../runs/demo-version");
    demoId = demo.DEMO_VERSION_ID;

    app = appMod.createApp();
    prisma = dbMod.prisma;
    await prisma.$connect();

    await prisma.simVersion.upsert({
      where: { id: demoId },
      update: {},
      create: {
        id: demoId,
        scriptName: "演示剧本",
        status: "published",
        config: demo.DEMO_VERSION_CONFIG
      }
    });

    const config = {
      roles: ["CEO"],
      clock: { quarters: 1, tickUnit: "week", ticksPerQuarter: 6, tickSeconds: 60 },
      initialState: { business: { BudgetPool: 1000 }, org: { "trust.CMO": 0.5 } }
    };
    await prisma.simVersion.upsert({
      where: { id: "fin-test-v1" },
      update: { config },
      create: { id: "fin-test-v1", scriptName: "FIN 测试", status: "published", config }
    });
    const event = {
      versionId: "fin-test-v1",
      module: "FIN",
      kind: "decision",
      type: "normal",
      narrative: { from: "CFO", channel: "email", subject: "发债", body: "测试" },
      selection: { mode: "one" },
      options: [{ id: "yes", label: "发", interaction: "single", scoreKey: { a: 1 }, effects: {} }],
      trigger: { kind: "start", delay_sec: 0 },
      responseWindowSec: 300,
      keySource: "placeholder-pending-sme"
    };
    await prisma.eventDef.upsert({
      where: { id: "fin_event" },
      update: event,
      create: { id: "fin_event", ...event }
    });

    const reg = await request(app).post("/api/auth/register").send({ name: "财务", email, password });
    cookie = cookieOf(reg);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("AC-02 清单里的 FIN：锁定、预留接口完整、无任何操作/状态/事件", async () => {
    const res = await request(app).get("/api/modules").set("Cookie", cookie);
    const fin = res.body.find((item: { id: string }) => item.id === "FIN");
    expect(fin).toBeTruthy();
    expect(fin.status).toBe("locked");
    expect(fin.operations).toEqual([]);
    expect(fin.stateVars).toEqual([]);
    expect(fin.normalEvents).toEqual([]);
    expect(fin.crisisEvents).toEqual([]);
    expect(fin.crossModuleEvents).toEqual([]);
    expect(fin.reservedInterfaces).toEqual({
      stateVars: ["cash", "leverage", "valuation", "stockPrice", "equityCapital"],
      operations: ["issueBond", "issueEquity", "buyback", "dividend"],
      events: ["shortSelling", "acquisition", "earnOut"]
    });

    for (const item of res.body) {
      expect(item).toMatchObject({
        id: expect.any(String),
        name: expect.any(String),
        version: expect.any(String),
        status: expect.stringMatching(/^(active|locked)$/),
        configSchema: expect.any(Object),
        operations: expect.any(Array),
        stateVars: expect.any(Array),
        normalEvents: expect.any(Array),
        crisisEvents: expect.any(Array),
        crossModuleEvents: expect.any(Array)
      });
      if (item.status === "active") expect(item.reservedInterfaces).toBeUndefined();
    }
  });

  it("FIN 不能进入启用清单，也不能承载事件", async () => {
    const enable = await request(app)
      .put(`/api/modules/author/${demoId}`)
      .set("Cookie", cookie)
      .send({ enabledModules: ["MKT", "FIN"] });
    expect(enable.status).toBe(400);
    expect(enable.body.error.code).toBe("INVALID_MODULE_CONFIG");

    const start = await request(app)
      .post("/api/runs")
      .set("Cookie", cookie)
      .send({ versionId: "fin-test-v1", roleKey: "CEO" });
    expect(start.status).toBe(400);
    expect(start.body.error.code).toBe("FIN_MODULE_RESERVED");
  });
});
