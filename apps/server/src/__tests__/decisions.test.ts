import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const emailA = `dec_a_${stamp}@test.local`;
const emailB = `dec_b_${stamp}@test.local`;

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

async function inbox(runId: string): Promise<request.Response> {
  return request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookieA);
}

describeDb("S2.2 作答与键表计分（契约 DecisionReceipt）", () => {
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

  it("收件箱只返回玩家可见字段，不泄露键值与效果", async () => {
    const runId = await startRun();
    const res = await inbox(runId);

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    const item = res.body.items[0];
    expect(Object.keys(item).sort()).toEqual(
      ["deadlineAtMs", "deliveredAtMs", "deliverySeq", "delivery_id", "event_def_id", "kind", "module", "narrative", "options", "selection", "status", "type"].sort()
    );
    expect(item.status).toBe("pending");
    expect(item.options).toHaveLength(3);
    expect(Object.keys(item.options[0]).sort()).toEqual(["id", "interaction", "label"]);
    expect(JSON.stringify(item)).not.toContain("scoreKey");
    expect(JSON.stringify(item)).not.toContain("effects");
  });

  it("缺少 Idempotency-Key：400", async () => {
    const runId = await startRun();
    const item = (await inbox(runId)).body.items[0];
    const res = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookieA)
      .send({ delivery_id: item.delivery_id, interaction: "single", optionId: "approve" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("MISSING_IDEMPOTENCY_KEY");
  });

  it("批准：回执字段与键表分符合契约，决策落库", async () => {
    const runId = await startRun();
    const item = (await inbox(runId)).body.items[0];

    const res = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookieA)
      .set("Idempotency-Key", `k-${Date.now()}`)
      .send({ delivery_id: item.delivery_id, interaction: "single", optionId: "approve", latencyMs: 1234 });

    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(
      ["acceptedAtMs", "delivery_id", "inputSeq", "keyScore", "newState", "scoredLatencyMs", "timeScore"].sort()
    );
    expect(res.body.delivery_id).toBe(item.delivery_id);
    expect(res.body.inputSeq).toBe(1);
    expect(res.body.keyScore).toBeCloseTo(0.8, 5);
    expect(res.body.timeScore).toBe(1);
    expect(res.body.scoredLatencyMs).toBe(res.body.acceptedAtMs - item.deliveredAtMs);

    const stored = await prisma.decision.findFirst({ where: { runId } });
    expect(stored).toBeTruthy();
    expect(stored!.optionId).toBe("approve");
    expect(stored!.keyRaw).toBe(2);
    expect(stored!.keyScore).toBeCloseTo(0.8, 5);

    const after = await inbox(runId);
    expect(after.body.items[0].status).toBe("answered");
  });

  it("驳回与折半：键表分不同（0 与 1）", async () => {
    const rejectRun = await startRun();
    const rejectItem = (await inbox(rejectRun)).body.items[0];
    const reject = await request(app)
      .post(`/api/runs/${rejectRun}/decisions`)
      .set("Cookie", cookieA)
      .set("Idempotency-Key", `r-${Date.now()}`)
      .send({ delivery_id: rejectItem.delivery_id, interaction: "single", optionId: "reject" });
    expect(reject.status).toBe(200);
    expect(reject.body.keyScore).toBe(0);

    const halfRun = await startRun();
    const halfItem = (await inbox(halfRun)).body.items[0];
    const half = await request(app)
      .post(`/api/runs/${halfRun}/decisions`)
      .set("Cookie", cookieA)
      .set("Idempotency-Key", `h-${Date.now()}`)
      .send({ delivery_id: halfItem.delivery_id, interaction: "single", optionId: "half" });
    expect(half.status).toBe(200);
    expect(half.body.keyScore).toBe(1);
  });

  it("幂等：同键同负载返回原回执，不产生第二条决策", async () => {
    const runId = await startRun();
    const item = (await inbox(runId)).body.items[0];
    const key = `idem-${Date.now()}`;
    const payload = { delivery_id: item.delivery_id, interaction: "single", optionId: "approve" };

    const first = await request(app).post(`/api/runs/${runId}/decisions`).set("Cookie", cookieA).set("Idempotency-Key", key).send(payload);
    const second = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookieA)
      .set("Idempotency-Key", key)
      .send({ ...payload, latencyMs: 99999 });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(await prisma.decision.count({ where: { runId } })).toBe(1);
  });

  it("幂等：同键异负载 409；同实例新键重复 409", async () => {
    const runId = await startRun();
    const item = (await inbox(runId)).body.items[0];
    const key = `conflict-${Date.now()}`;

    await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookieA)
      .set("Idempotency-Key", key)
      .send({ delivery_id: item.delivery_id, interaction: "single", optionId: "approve" });

    const conflict = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookieA)
      .set("Idempotency-Key", key)
      .send({ delivery_id: item.delivery_id, interaction: "single", optionId: "reject" });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");

    const duplicate = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookieA)
      .set("Idempotency-Key", `another-${Date.now()}`)
      .send({ delivery_id: item.delivery_id, interaction: "single", optionId: "half" });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("ALREADY_ANSWERED");
  });

  it("GET /runs/:id/decisions：回显已作答选项，越权 404", async () => {
    const runId = await startRun();
    const item = (await inbox(runId)).body.items[0];

    await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookieA)
      .set("Idempotency-Key", `rec-${Date.now()}`)
      .send({ delivery_id: item.delivery_id, interaction: "single", optionId: "reject" });

    const res = await request(app).get(`/api/runs/${runId}/decisions`).set("Cookie", cookieA);
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({ delivery_id: item.delivery_id, optionId: "reject", inputSeq: 1 });

    const other = await request(app).get(`/api/runs/${runId}/decisions`).set("Cookie", cookieB);
    expect(other.status).toBe(404);
  });

  it("并发作答同一实例：只成功一次，状态只应用一次", async () => {
    const runId = await startRun();
    const item = (await inbox(runId)).body.items[0];
    const payload = (optionId: string) => ({ delivery_id: item.delivery_id, interaction: "single", optionId });

    const [a, b] = await Promise.all([
      request(app).post(`/api/runs/${runId}/decisions`).set("Cookie", cookieA).set("Idempotency-Key", `race-a-${runId}`).send(payload("approve")),
      request(app).post(`/api/runs/${runId}/decisions`).set("Cookie", cookieA).set("Idempotency-Key", `race-b-${runId}`).send(payload("reject"))
    ]);

    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await prisma.decision.count({ where: { runId } })).toBe(1);
    expect(await prisma.stateSnapshot.count({ where: { runId } })).toBe(1);
  });

  it("超时：超过作答时限返回 409 EXPIRED", async () => {
    const runId = await startRun();
    const item = (await inbox(runId)).body.items[0];
    await prisma.run.update({ where: { id: runId }, data: { startedAt: new Date(Date.now() - 5_000) } });
    await prisma.delivery.update({ where: { id: item.delivery_id }, data: { deadlineAtMs: 1_000 } });

    const res = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookieA)
      .set("Idempotency-Key", `exp-${Date.now()}`)
      .send({ delivery_id: item.delivery_id, interaction: "single", optionId: "approve" });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("EXPIRED");
  });

  it("别人的对局：404", async () => {
    const runId = await startRun();
    const res = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookieB);
    expect(res.status).toBe(404);
  });
});