import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const email = `crisis_${stamp}@test.local`;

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

describeDb("S3.8 危机事件：45 秒弹窗、应对改状态", () => {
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

    for (const event of demo.DEMO_EVENTS) {
      const data = {
        versionId: demoId,
        module: event.module,
        kind: event.kind,
        type: event.type,
        narrative: event.narrative,
        selection: event.selection,
        options: event.options,
        trigger: event.trigger,
        responseWindowSec: event.responseWindowSec,
        keySource: event.keySource
      };
      await prisma.eventDef.upsert({ where: { id: event.event_def_id }, update: data, create: { id: event.event_def_id, ...data } });
    }

    const reg = await request(app).post("/api/auth/register").send({ name: "危机", email, password });
    cookie = cookieOf(reg);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("45 秒送达危机：type=crisis、channel=popup", async () => {
    const runId = await startRun();
    await backdate(runId, 31);

    const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
    const crisis = inbox.body.items.find((item: { event_def_id: string }) => item.event_def_id === "ev4_crisis");
    expect(crisis).toBeTruthy();
    expect(crisis.type).toBe("crisis");
    expect(crisis.narrative.channel).toBe("popup");
    expect(crisis.status).toBe("pending");
    expect(crisis.deliveredAtMs).toBe(30000);

    const check = await prisma.runEvent.findFirst({ where: { runId, kind: "crisis_check" } });
    expect(check).toBeTruthy();
    expect((check!.payload as { hit: boolean }).hit).toBe(true);
  });

  it("公开召回：媒体关系与舆情上升、预算下降", async () => {
    const runId = await startRun();
    await backdate(runId, 31);
    const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
    const crisis = inbox.body.items.find((item: { event_def_id: string }) => item.event_def_id === "ev4_crisis");

    const res = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookie)
      .set("Idempotency-Key", `crisis-${runId}`)
      .send({ delivery_id: crisis.delivery_id, interaction: "single", optionId: "recall" });

    expect(res.status).toBe(200);
    expect(res.body.newState.org.mediaRelation).toBeCloseTo(0.7, 5);
    expect(res.body.newState.business.Sentiment).toBeCloseTo(0.6, 5);
    expect(res.body.newState.business.BudgetPool).toBe(920);

    const again = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookie)
      .set("Idempotency-Key", `crisis2-${runId}`)
      .send({ delivery_id: crisis.delivery_id, interaction: "single", optionId: "silent" });
    expect(again.status).toBe(409);
  });

  it("同键重试：取回原回执，不重复改状态", async () => {
    const runId = await startRun();
    await backdate(runId, 31);
    const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
    const crisis = inbox.body.items.find((item: { event_def_id: string }) => item.event_def_id === "ev4_crisis");
    const key = `replay-${runId}`;
    const payload = { delivery_id: crisis.delivery_id, interaction: "single", optionId: "recall" };

    const first = await request(app).post(`/api/runs/${runId}/decisions`).set("Cookie", cookie).set("Idempotency-Key", key).send(payload);
    const second = await request(app).post(`/api/runs/${runId}/decisions`).set("Cookie", cookie).set("Idempotency-Key", key).send(payload);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
  });

  it("低调处理：舆情与媒体关系下降", async () => {
    const runId = await startRun();
    await backdate(runId, 31);
    const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
    const crisis = inbox.body.items.find((item: { event_def_id: string }) => item.event_def_id === "ev4_crisis");

    const res = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookie)
      .set("Idempotency-Key", `crisis-s-${runId}`)
      .send({ delivery_id: crisis.delivery_id, interaction: "single", optionId: "silent" });

    expect(res.status).toBe(200);
    expect(res.body.newState.org.mediaRelation).toBeCloseTo(0.3, 5);
    expect(res.body.newState.business.Sentiment).toBeCloseTo(0.35, 5);
  });
});