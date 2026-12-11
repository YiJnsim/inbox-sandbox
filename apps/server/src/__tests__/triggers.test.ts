import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const email = `trig_${stamp}@test.local`;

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

async function answerBudget(runId: string, optionId: string): Promise<request.Response> {
  const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
  const budget = inbox.body.items.find((item: { event_def_id: string }) => item.event_def_id === "ev_demo_budget");
  return request(app)
    .post(`/api/runs/${runId}/decisions`)
    .set("Cookie", cookie)
    .set("Idempotency-Key", `trig-${runId}-${optionId}`)
    .send({ delivery_id: budget.delivery_id, interaction: "single", optionId });
}

describeDb("S3.7 分支触发：选项 → 延时后续事件", () => {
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

    const reg = await request(app).post("/api/auth/register").send({ name: "分支", email, password });
    cookie = cookieOf(reg);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("批准后 20 秒收到研发抗议、40 秒收到竞品降价", async () => {
    const runId = await startRun();
    const decision = await answerBudget(runId, "approve");
    expect(decision.status).toBe(200);

    const scheduled = await prisma.scheduledTrigger.findMany({ where: { runId }, orderBy: { dueAtMs: "asc" } });
    expect(scheduled).toHaveLength(2);
    expect(scheduled.map((item) => item.eventDefId)).toEqual(["ev_demo_rnd_protest", "ev_demo_price_war"]);
    expect(scheduled[0]!.status).toBe("pending");

    await backdate(runId, 21);
    const at21 = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
    const ids21 = at21.body.items.map((item: { event_def_id: string }) => item.event_def_id);
    expect(ids21).toContain("ev_demo_rnd_protest");
    expect(ids21).not.toContain("ev_demo_price_war");

    await backdate(runId, 41);
    const at41 = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
    const ids41 = at41.body.items.map((item: { event_def_id: string }) => item.event_def_id);
    expect(ids41).toContain("ev_demo_price_war");
    expect(new Set(ids41).size).toBe(ids41.length);

    const delivered = await prisma.scheduledTrigger.findMany({ where: { runId } });
    expect(delivered.every((item) => item.status === "delivered")).toBe(true);
  });

  it("驳回：不产生后续分支", async () => {
    const runId = await startRun();
    expect((await answerBudget(runId, "reject")).status).toBe(200);

    const scheduled = await prisma.scheduledTrigger.count({ where: { runId } });
    expect(scheduled).toBe(0);

    await backdate(runId, 41);
    const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
    const ids = inbox.body.items.map((item: { event_def_id: string }) => item.event_def_id);
    expect(ids).not.toContain("ev_demo_rnd_protest");
    expect(ids).not.toContain("ev_demo_price_war");
  });

  it("重复推进不会重复投递分支事件", async () => {
    const runId = await startRun();
    await answerBudget(runId, "approve");
    await backdate(runId, 41);

    await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
    await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);

    const followUps = await prisma.delivery.count({ where: { runId, eventDefId: { in: ["ev_demo_rnd_protest", "ev_demo_price_war"] } } });
    expect(followUps).toBe(2);
  });
});
