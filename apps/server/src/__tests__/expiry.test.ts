import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const email = `expiry_${stamp}@test.local`;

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

describeDb("S3.8 过期未答：计入低分档（键表 0、最后一档时间分），不伪造选项", () => {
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

    const reg = await request(app).post("/api/auth/register").send({ name: "过期", email, password });
    cookie = cookieOf(reg);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("结束时未答邮件全部记过期，时间分取最后一档、键表分 0", async () => {
    const created = await request(app).post("/api/runs").set("Cookie", cookie).send({ versionId: demoId, roleKey: "CEO" });
    const runId = created.body.runId as string;
    await prisma.run.update({ where: { id: runId }, data: { startedAt: new Date(Date.now() - 125_000) } });

    const res = await request(app).get(`/api/runs/${runId}`).set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("finished");

    const expired = await prisma.expiredInstance.findMany({ where: { runId } });
    expect(expired.length).toBeGreaterThanOrEqual(3);
    for (const item of expired) {
      expect(item.keyScore).toBe(0);
      expect(item.timeScore).toBeCloseTo(0.3, 5);
    }

    const pending = await prisma.delivery.count({ where: { runId, status: "pending" } });
    expect(pending).toBe(0);

    const expiredEvents = await prisma.runEvent.count({ where: { runId, kind: "expired" } });
    expect(expiredEvents).toBeGreaterThanOrEqual(3);
  });

  it("作答后不会再把该实例记为过期", async () => {
    const created = await request(app).post("/api/runs").set("Cookie", cookie).send({ versionId: demoId, roleKey: "CEO" });
    const runId = created.body.runId as string;

    const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
    const budget = inbox.body.items[0];
    const decision = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookie)
      .set("Idempotency-Key", `exp-${runId}`)
      .send({ delivery_id: budget.delivery_id, interaction: "single", optionId: "approve" });
    expect(decision.status).toBe(200);

    await prisma.run.update({ where: { id: runId }, data: { startedAt: new Date(Date.now() - 125_000) } });
    await request(app).get(`/api/runs/${runId}`).set("Cookie", cookie);

    const record = await prisma.expiredInstance.findUnique({ where: { deliveryId: budget.delivery_id } });
    expect(record).toBeNull();
  });
});
