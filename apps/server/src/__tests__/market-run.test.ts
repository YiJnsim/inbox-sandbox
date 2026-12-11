import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const email = `market_${stamp}@test.local`;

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

async function startRun(): Promise<string> {
  const res = await request(app).post("/api/runs").set("Cookie", cookie).send({ versionId: demoId, roleKey: "CEO" });
  expect(res.status).toBe(201);
  return res.body.runId as string;
}

async function backdate(runId: string, seconds: number): Promise<void> {
  await prisma.run.update({ where: { id: runId }, data: { startedAt: new Date(Date.now() - seconds * 1000) } });
}

describeDb("S3.4 市场环境：每 tick 营收获利、季末结算、同种子可复现", () => {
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
      update: { status: "published", config: demo.DEMO_VERSION_CONFIG },
      create: { id: demoId, scriptName: "演示剧本", status: "published", config: demo.DEMO_VERSION_CONFIG }
    });
    await prisma.eventDef.upsert({
      where: { id: demo.DEMO_EVENT.event_def_id },
      update: {},
      create: {
        id: demo.DEMO_EVENT.event_def_id,
        versionId: demoId,
        module: demo.DEMO_EVENT.module,
        kind: demo.DEMO_EVENT.kind,
        type: demo.DEMO_EVENT.type,
        narrative: demo.DEMO_EVENT.narrative,
        selection: demo.DEMO_EVENT.selection,
        options: demo.DEMO_EVENT.options,
        responseWindowSec: demo.DEMO_EVENT.responseWindowSec,
        keySource: demo.DEMO_EVENT.keySource
      }
    });

    const reg = await request(app).post("/api/auth/register").send({ name: "市场", email, password });
    cookie = cookieOf(reg);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("每 tick 累加营收，tick 事件带需求量与增量", async () => {
    const runId = await startRun();
    await backdate(runId, 11);

    const res = await request(app).get(`/api/runs/${runId}`).set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.state.business.Revenue).toBeGreaterThan(0);

    const ticks = await prisma.runEvent.findMany({ where: { runId, kind: "tick" }, orderBy: { seq: "asc" } });
    expect(ticks).toHaveLength(2);
    const payload = ticks[0]!.payload as { demand: number; revenue: number };
    expect(payload.demand).toBeGreaterThan(0);
    expect(payload.revenue).toBeGreaterThan(0);

    const market = (await prisma.run.findUnique({ where: { id: runId } }))!.market as {
      demand: number;
      lastTick: number;
    };
    expect(market.lastTick).toBe(2);
    expect(market.demand).toBeGreaterThan(0);
  });

  it("季末结算：quarter 事件记录当季营收，随后本季营收归零", async () => {
    const runId = await startRun();
    await backdate(runId, 31);

    const res = await request(app).get(`/api/runs/${runId}`).set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.clock.quarter).toBe(2);

    const quarters = await prisma.runEvent.findMany({ where: { runId, kind: "quarter" } });
    expect(quarters).toHaveLength(1);
    const payload = quarters[0]!.payload as { endedQuarter: number; revenue: number };
    expect(payload.endedQuarter).toBe(1);
    expect(payload.revenue).toBeGreaterThan(0);

    // 新一季刚开始，营收只累计了本季已走过的 tick，远小于上季总额
    expect(res.body.state.business.Revenue).toBeLessThan(payload.revenue);
  });

  it("同种子同决策序列：营收与市场序列完全一致", async () => {
    const runA = await startRun();
    const runB = await startRun();
    await prisma.run.update({ where: { id: runA }, data: { seed: "424242" } });
    await prisma.run.update({ where: { id: runB }, data: { seed: "424242" } });
    await backdate(runA, 11);
    await backdate(runB, 11);

    const a = await request(app).get(`/api/runs/${runA}`).set("Cookie", cookie);
    const b = await request(app).get(`/api/runs/${runB}`).set("Cookie", cookie);

    expect(a.body.state.business.Revenue).toBeCloseTo(b.body.state.business.Revenue, 6);

    const eventsA = await prisma.runEvent.findMany({ where: { runId: runA, kind: "tick" }, orderBy: { seq: "asc" } });
    const eventsB = await prisma.runEvent.findMany({ where: { runId: runB, kind: "tick" }, orderBy: { seq: "asc" } });
    expect(eventsA.map((event) => event.payload)).toEqual(eventsB.map((event) => event.payload));
  });
});
