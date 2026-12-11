import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const email = `deliv_${stamp}@test.local`;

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

async function inbox(runId: string) {
  return request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
}

describeDb("S3.6 事件引擎：按计划时刻投递、不重复", () => {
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

    const reg = await request(app).post("/api/auth/register").send({ name: "投递", email, password });
    cookie = cookieOf(reg);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("开局 1 封；15 秒后 2 封；30 秒后 3 封，投递时刻与序号正确", async () => {
    const runId = await startRun();

    const first = await inbox(runId);
    expect(first.status).toBe(200);
    expect(first.body.items).toHaveLength(1);
    expect(first.body.items[0].deliverySeq).toBe(1);
    expect(first.body.items[0].deliveredAtMs).toBe(0);

    await backdate(runId, 16);
    const second = await inbox(runId);
    expect(second.body.items).toHaveLength(2);
    expect(second.body.items[1].deliverySeq).toBe(2);
    expect(second.body.items[1].deliveredAtMs).toBe(15000);
    expect(second.body.items[1].status).toBe("pending");

    await backdate(runId, 31);
    const third = await inbox(runId);
    expect(third.body.items).toHaveLength(4);
    expect(third.body.items[2].deliverySeq).toBe(3);
    expect(third.body.items[2].deliveredAtMs).toBe(30000);
    expect(third.body.items[3].event_def_id).toBe("ev2_crisis");
  });

  it("重复刷新不会重复投递（每封只有一条记录）", async () => {
    const runId = await startRun();
    await backdate(runId, 31);

    await inbox(runId);
    await inbox(runId);
    await request(app).get(`/api/runs/${runId}`).set("Cookie", cookie);

    const count = await prisma.delivery.count({ where: { runId } });
    expect(count).toBe(4);

    const deliveredEvents = await prisma.runEvent.count({ where: { runId, kind: "delivered" } });
    expect(deliveredEvents).toBe(4);
  });

  it("第二封可以正常作答（复用键表与状态效果）", async () => {
    const runId = await startRun();
    await backdate(runId, 16);

    const list = (await inbox(runId)).body.items;
    const supplier = list.find((item: { event_def_id: string }) => item.event_def_id === "ev2_supplier");
    expect(supplier).toBeTruthy();

    const res = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookie)
      .set("Idempotency-Key", `deliv-${runId}`)
      .send({ delivery_id: supplier.delivery_id, interaction: "single", optionId: "backup" });

    expect(res.status).toBe(200);
    expect(res.body.keyScore).toBeGreaterThanOrEqual(0);
    expect(res.body.newState.business.BudgetPool).toBe(880);
  });
});