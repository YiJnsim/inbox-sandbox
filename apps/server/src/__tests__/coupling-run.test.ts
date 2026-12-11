import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const email = `couple_${stamp}@test.local`;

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

async function read(runId: string) {
  return request(app).get(`/api/runs/${runId}`).set("Cookie", cookie);
}

describeDb("S3.5 耦合：摩擦改变 → 下一季交付效率与营收下降（跨季滞后）", () => {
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
      update: { options: demo.DEMO_EVENT.options },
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

    const reg = await request(app).post("/api/auth/register").send({ name: "耦合", email, password });
    cookie = cookieOf(reg);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("同季内交付效率冻结：审批把摩擦 0.2→0.4，本季效率不变；下一季才下降", async () => {
    const runId = await startRun();
    const initial = await read(runId);
    const effBefore = initial.body.state.business.DeliveryEff as number;
    expect(effBefore).toBeCloseTo(0.8968, 3);

    const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
    const decision = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookie)
      .set("Idempotency-Key", `c-${runId}`)
      .send({ delivery_id: inbox.body.items[0].delivery_id, interaction: "single", optionId: "approve" });
    expect(decision.status).toBe(200);
    expect(decision.body.newState.org["friction.RND.OPS"]).toBeCloseTo(0.4, 5);
    expect(decision.body.newState.business.DeliveryEff).toBeCloseTo(effBefore, 5);

    await backdate(runId, 25);
    const q1 = await read(runId);
    expect(q1.body.clock.quarter).toBe(1);
    expect(q1.body.state.business.DeliveryEff).toBeCloseTo(effBefore, 5);

    await backdate(runId, 36);
    const q2 = await read(runId);
    expect(q2.body.clock.quarter).toBe(2);
    expect(q2.body.state.business.DeliveryEff).toBeCloseTo(0.6136, 3);
    expect(q2.body.state.business.DeliveryEff).toBeLessThan(effBefore);
  });

  it("对照局：不改变摩擦，下一季交付效率不变", async () => {
    const control = await startRun();
    await backdate(control, 36);
    const res = await read(control);
    expect(res.body.clock.quarter).toBe(2);
    expect(res.body.state.business.DeliveryEff).toBeCloseTo(0.8968, 3);
  });
});