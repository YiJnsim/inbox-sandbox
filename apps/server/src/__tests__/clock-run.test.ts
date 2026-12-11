import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const email = `clock_${stamp}@test.local`;

let app: Express;
let prisma: PrismaClient;
let cookie = "";
let demoId = "";

function cookieOf(res: request.Response): string {
  const raw = res.headers["set-cookie"];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const token = list.find((item: string) => item.startsWith("token="));
  if (!token) throw new Error("鏈嬁鍒?Cookie");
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

describeDb("S3.3 tick 鎺ㄨ繘涓庤储瀛ｄ簨浠讹紙5 绉?tick銆? tick/瀛ｃ€? 瀛ｏ級", () => {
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
      create: { id: demoId, scriptName: "婕旂ず鍓ф湰", status: "published", config: demo.DEMO_VERSION_CONFIG }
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

    const reg = await request(app).post("/api/auth/register").send({ name: "鏃堕挓", email, password });
    cookie = cookieOf(reg);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("璺ㄨ繃 11 绉掞細tick=2锛宼ick 浜嬩欢鍙啓涓€娆?, async () => {
    const runId = await startRun();
    await backdate(runId, 11);

    const first = await request(app).get(`/api/runs/${runId}`).set("Cookie", cookie);
    expect(first.status).toBe(200);
    expect(first.body.clock.tick).toBe(2);
    expect(first.body.clock.quarter).toBe(1);
    expect(first.body.clock.elapsedMs).toBeGreaterThanOrEqual(11000);

    const second = await request(app).get(`/api/runs/${runId}`).set("Cookie", cookie);
    expect(second.body.clock.tick).toBe(2);

    const events = await prisma.runEvent.findMany({ where: { runId }, orderBy: { seq: "asc" } });
    expect(events.filter((event) => event.kind === "tick")).toHaveLength(2);
  });

  it("璺ㄨ繃 35 绉掞細杩涘叆绗?2 瀛ｏ紝鍐?quarter 浜嬩欢", async () => {
    const runId = await startRun();
    await backdate(runId, 35);

    const res = await request(app).get(`/api/runs/${runId}`).set("Cookie", cookie);
    expect(res.body.clock.quarter).toBe(2);
    expect(res.body.clock.tick).toBe(7);

    const quarters = await prisma.runEvent.findMany({ where: { runId, kind: "quarter" } });
    expect(quarters).toHaveLength(1);
    expect(quarters[0]!.quarter).toBe(1);
  });

  it("瓒呰繃 2 鍒嗛挓锛歠inished銆佹湭绛旀姇閫掕繃鏈熴€佷笉鑳藉啀浣滅瓟", async () => {
    const runId = await startRun();
    await backdate(runId, 125);

    const res = await request(app).get(`/api/runs/${runId}`).set("Cookie", cookie);
    expect(res.body.status).toBe("finished");
    expect(res.body.clock.nextTickAtMs).toBeNull();
    expect(res.body.clock.quarterEndsAtMs).toBeNull();

    const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
    expect(inbox.body.items[0].status).toBe("expired");

    const decision = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookie)
      .set("Idempotency-Key", `end-${runId}`)
      .send({ delivery_id: inbox.body.items[0].delivery_id, interaction: "single", optionId: "approve" });
    expect(decision.status).toBe(409);
    expect(["RUN_FINISHED", "EXPIRED"]).toContain(decision.body.error.code);

    const finishedEvents = await prisma.runEvent.findMany({ where: { runId, kind: "finished" } });
    expect(finishedEvents).toHaveLength(1);
  });

  it("鏃堕棿妗ｆ寜鏈嶅姟绔椂閽熻锛歜ackdate 40 绉掍綔绛旓紝鏃堕棿鍒嗚惤 0.70", async () => {
    const runId = await startRun();
    await backdate(runId, 40);

    const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
    const res = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookie)
      .set("Idempotency-Key", `late-${runId}`)
      .send({ delivery_id: inbox.body.items[0].delivery_id, interaction: "single", optionId: "approve" });

    expect(res.status).toBe(200);
    expect(res.body.scoredLatencyMs).toBeGreaterThanOrEqual(40000);
    expect(res.body.timeScore).toBeCloseTo(0.7, 5);
  });
});
