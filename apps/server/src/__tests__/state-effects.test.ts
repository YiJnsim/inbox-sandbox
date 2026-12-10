import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const email = `eff_${stamp}@test.local`;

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

async function answer(runId: string, optionId: string, key = `k-${Math.random()}`) {
  const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
  const deliveryId = inbox.body.items[0].delivery_id as string;
  return request(app)
    .post(`/api/runs/${runId}/decisions`)
    .set("Cookie", cookie)
    .set("Idempotency-Key", key)
    .send({ delivery_id: deliveryId, interaction: "single", optionId });
}

describeDb("S3.2 决策改状态（信任/预算/快照）", () => {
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
      update: {
        options: demo.DEMO_EVENT.options,
        responseWindowSec: demo.DEMO_EVENT.responseWindowSec
      },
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

    const reg = await request(app).post("/api/auth/register").send({ name: "效果", email, password });
    cookie = cookieOf(reg);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("批准：信任 0.50→0.70、预算 1000→800，落库并写快照", async () => {
    const runId = await startRun();
    const res = await answer(runId, "approve");
    expect(res.status).toBe(200);
    expect(res.body.newState.org["trust.CMO"]).toBeCloseTo(0.7, 5);
    expect(res.body.newState.business.BudgetPool).toBe(800);

    const stateRow = await prisma.runState.findUnique({ where: { runId } });
    expect((stateRow!.state as { org: Record<string, number> }).org["trust.CMO"]).toBeCloseTo(0.7, 5);

    const snapshots = await prisma.stateSnapshot.findMany({ where: { runId } });
    expect(snapshots).toHaveLength(1);
    expect((snapshots[0]!.state as { business: { BudgetPool: number } }).business.BudgetPool).toBe(800);
  });

  it("驳回：信任 0.50→0.40，预算不变", async () => {
    const runId = await startRun();
    const res = await answer(runId, "reject");
    expect(res.status).toBe(200);
    expect(res.body.newState.org["trust.CMO"]).toBeCloseTo(0.4, 5);
    expect(res.body.newState.business.BudgetPool).toBe(1000);
  });

  it("折半：信任不变、预算 900", async () => {
    const runId = await startRun();
    const res = await answer(runId, "half");
    expect(res.status).toBe(200);
    expect(res.body.newState.org["trust.CMO"]).toBeCloseTo(0.5, 5);
    expect(res.body.newState.business.BudgetPool).toBe(900);
  });

  it("预算不足：409 整笔拒绝，不写决策/状态/快照，投递仍待答", async () => {
    const runId = await startRun();
    const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
    const deliveryId = inbox.body.items[0].delivery_id as string;

    const stateRow = await prisma.runState.findUnique({ where: { runId } });
    const state = stateRow!.state as { business: Record<string, number>; org: Record<string, number> };
    state.business.BudgetPool = 50;
    await prisma.runState.update({ where: { runId }, data: { state } });

    const res = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookie)
      .set("Idempotency-Key", `poor-${runId}`)
      .send({ delivery_id: deliveryId, interaction: "single", optionId: "approve" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INSUFFICIENT_BUDGET");
    expect(await prisma.decision.count({ where: { runId } })).toBe(0);
    expect(await prisma.stateSnapshot.count({ where: { runId } })).toBe(0);
    expect((await prisma.delivery.findUnique({ where: { id: deliveryId } }))!.status).toBe("pending");
  });

  it("组织值截断：信任 0.95 + 2 点 → 1.00", async () => {
    const runId = await startRun();
    const stateRow = await prisma.runState.findUnique({ where: { runId } });
    const state = stateRow!.state as { business: Record<string, number>; org: Record<string, number> };
    state.org["trust.CMO"] = 0.95;
    await prisma.runState.update({ where: { runId }, data: { state } });

    const res = await answer(runId, "approve");
    expect(res.status).toBe(200);
    expect(res.body.newState.org["trust.CMO"]).toBe(1);
  });

  it("幂等重放：返回原状态，不重复改状态", async () => {
    const runId = await startRun();
    const key = `idem-${runId}`;
    const first = await answer(runId, "approve", key);
    const second = await answer(runId, "approve", key);
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(await prisma.stateSnapshot.count({ where: { runId } })).toBe(1);
  });
});
