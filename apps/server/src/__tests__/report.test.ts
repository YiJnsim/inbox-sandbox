import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const emailA = `rep_a_${stamp}@test.local`;
const emailB = `rep_b_${stamp}@test.local`;

let app: Express;
let prisma: PrismaClient;
let cookieA = "";
let cookieB = "";
let demoId = "";

function cookieOf(res: request.Response): string {
  const raw = res.headers["set-cookie"];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const token = list.find((item: string) => item.startsWith("token="));
  if (!token) throw new Error("未拿到 Cookie");
  return token.split(";")[0]!;
}

async function startRun(): Promise<string> {
  const res = await request(app).post("/api/runs").set("Cookie", cookieA).send({ versionId: demoId, roleKey: "CEO" });
  expect(res.status).toBe(201);
  return res.body.runId as string;
}

describeDb("S2.4 报告（契约 RunReport，状态通道缺失 → provisional/null）", () => {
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
      update: { options: demo.DEMO_EVENT.options, responseWindowSec: demo.DEMO_EVENT.responseWindowSec },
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

    const a = await request(app).post("/api/auth/register").send({ name: "A", email: emailA, password });
    cookieA = cookieOf(a);
    const b = await request(app).post("/api/auth/register").send({ name: "B", email: emailB, password });
    cookieB = cookieOf(b);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("未作答：四模块全 null，status=provisional，total=null，字段严格", async () => {
    const runId = await startRun();
    const res = await request(app).get(`/api/runs/${runId}/report`).set("Cookie", cookieA);

    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(["modules", "runId", "status", "total"].sort());
    expect(res.body.status).toBe("provisional");
    expect(res.body.total).toBeNull();
    expect(res.body.modules).toHaveLength(4);
    expect(res.body.modules.map((m: { module: string }) => m.module)).toEqual(["MKT", "OPS", "RND", "HR"]);

    for (const module of res.body.modules) {
      expect(Object.keys(module).sort()).toEqual(
        ["keyScore", "module", "normalizedWeight", "stateScore", "timeScore", "total"].sort()
      );
      expect(module.keyScore).toBeNull();
      expect(module.timeScore).toBeNull();
      expect(module.stateScore).toBeNull();
      expect(module.total).toBeNull();
    }

    const weights = res.body.modules.map((m: { normalizedWeight: number }) => Number(m.normalizedWeight.toFixed(2)));
    expect(weights).toEqual([0.3, 0.25, 0.25, 0.2]);
  });

  it("答完一题：MKT 有键表分与时间分，其余模块仍为 null，总分仍 null", async () => {
    const runId = await startRun();
    const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookieA);
    const deliveryId = inbox.body.items[0].delivery_id;

    const decision = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookieA)
      .set("Idempotency-Key", `rep-${Date.now()}`)
      .send({ delivery_id: deliveryId, interaction: "single", optionId: "approve" });
    expect(decision.status).toBe(200);

    const res = await request(app).get(`/api/runs/${runId}/report`).set("Cookie", cookieA);
    expect(res.status).toBe(200);

    const mkt = res.body.modules.find((m: { module: string }) => m.module === "MKT");
    expect(mkt.keyScore).toBeCloseTo(0.8, 5);
    expect(mkt.timeScore).toBeCloseTo(1, 5);
    expect(mkt.stateScore).toBeNull();
    expect(mkt.total).toBeNull();

    const ops = res.body.modules.find((m: { module: string }) => m.module === "OPS");
    expect(ops.keyScore).toBeNull();
    expect(ops.timeScore).toBeNull();

    expect(res.body.status).toBe("provisional");
    expect(res.body.total).toBeNull();
  });

  it("未登录 401；别人的报告 404", async () => {
    const runId = await startRun();
    const anonymous = await request(app).get(`/api/runs/${runId}/report`);
    expect(anonymous.status).toBe(401);

    const other = await request(app).get(`/api/runs/${runId}/report`).set("Cookie", cookieB);
    expect(other.status).toBe(404);
  });
});