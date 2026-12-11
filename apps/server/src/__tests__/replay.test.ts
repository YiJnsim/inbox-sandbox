import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const email = `replay_${stamp}@test.local`;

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

async function startRun(versionId = demoId): Promise<string> {
  const res = await request(app).post("/api/runs").set("Cookie", cookie).send({ versionId, roleKey: "CEO" });
  expect(res.status).toBe(201);
  return res.body.runId as string;
}

async function answerBudget(runId: string, optionId: string) {
  const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
  return request(app)
    .post(`/api/runs/${runId}/decisions`)
    .set("Cookie", cookie)
    .set("Idempotency-Key", `rp-${runId}-${optionId}`)
    .send({ delivery_id: inbox.body.items[0].delivery_id, interaction: "single", optionId });
}

describeDb("S3.9 确定性种子与复盘", () => {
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

    // 一个没有事件定义的空版本，用于 409 场景
    await prisma.simVersion.upsert({
      where: { id: "empty-version" },
      update: {},
      create: {
        id: "empty-version",
        scriptName: "空版本",
        status: "published",
        config: {
          roles: ["CEO"],
          clock: { quarters: 1, tickUnit: "week", ticksPerQuarter: 6, tickSeconds: 60 },
          initialState: { business: { BudgetPool: 1000 }, org: { "trust.CMO": 0.5 } }
        }
      }
    });

    const reg = await request(app).post("/api/auth/register").send({ name: "复盘", email, password });
    cookie = cookieOf(reg);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("复盘：同版本同种子同角色，不复制作答与得分", async () => {
    const sourceId = await startRun();
    const source = await prisma.run.findUniqueOrThrow({ where: { id: sourceId } });
    expect((await answerBudget(sourceId, "approve")).status).toBe(200);

    const res = await request(app).post(`/api/runs/${sourceId}/replay`).set("Cookie", cookie);
    expect(res.status).toBe(201);
    expect(Object.keys(res.body).sort()).toEqual(["clock", "clockConfig", "roleKey", "runId", "state", "status", "versionId"].sort());
    expect(res.body.runId).not.toBe(sourceId);
    expect(res.body.versionId).toBe(source.versionId);
    expect(res.body.state.business.BudgetPool).toBe(1000);
    expect(res.body.clock.tick).toBe(0);

    const replay = await prisma.run.findUniqueOrThrow({ where: { id: res.body.runId } });
    expect(replay.seed).toBe(source.seed);
    expect(replay.roleKey).toBe(source.roleKey);
    expect(replay.rulesVersion).toBe(source.rulesVersion);
    expect(await prisma.decision.count({ where: { runId: replay.id } })).toBe(0);
    expect(await prisma.stateSnapshot.count({ where: { runId: replay.id } })).toBe(0);
    expect(JSON.stringify(res.body)).not.toContain("seed");
  });

  it("同种子 + 同选择 + 同时点：状态与分数一致", async () => {
    const sourceId = await startRun();
    const source = await prisma.run.findUniqueOrThrow({ where: { id: sourceId } });
    await prisma.run.update({ where: { id: sourceId }, data: { startedAt: new Date(Date.now() - 10_000) } });
    const sourceDecision = await answerBudget(sourceId, "approve");
    expect(sourceDecision.status).toBe(200);

    const replayed = await request(app).post(`/api/runs/${sourceId}/replay`).set("Cookie", cookie);
    const replayId = replayed.body.runId as string;
    await prisma.run.update({ where: { id: replayId }, data: { startedAt: new Date(Date.now() - 10_000) } });
    const replayDecision = await answerBudget(replayId, "approve");
    expect(replayDecision.status).toBe(200);

    expect(replayDecision.body.keyScore).toBeCloseTo(sourceDecision.body.keyScore, 6);
    expect(replayDecision.body.timeScore).toBeCloseTo(sourceDecision.body.timeScore, 6);
    expect(replayDecision.body.newState).toEqual(sourceDecision.body.newState);

    const replayRun = await prisma.run.findUniqueOrThrow({ where: { id: replayId } });
    expect(replayRun.seed).toBe(source.seed);
  });

  it("不同选择 → 不同结果", async () => {
    const aId = await startRun();
    const bId = await startRun();
    await prisma.run.update({ where: { id: aId }, data: { seed: "777001" } });
    await prisma.run.update({ where: { id: bId }, data: { seed: "777001" } });

    const a = await answerBudget(aId, "approve");
    const b = await answerBudget(bId, "reject");
    expect(a.body.newState.org["trust.CMO"]).not.toBeCloseTo(b.body.newState.org["trust.CMO"], 5);
  });

  it("冻结上下文缺失或版本不可用：409，不回退", async () => {
    const sourceId = await startRun();
    await prisma.run.update({ where: { id: sourceId }, data: { frozenContext: null } });
    const missing = await request(app).post(`/api/runs/${sourceId}/replay`).set("Cookie", cookie);
    expect(missing.status).toBe(409);
    expect(missing.body.error.code).toBe("REPLAY_CONTEXT_UNAVAILABLE");

    const emptyRunId = await startRun("empty-version");
    const empty = await request(app).post(`/api/runs/${emptyRunId}/replay`).set("Cookie", cookie);
    expect(empty.status).toBe(409);
    expect(empty.body.error.code).toBe("REPLAY_CONTEXT_UNAVAILABLE");
  });

  it("规则版本不匹配：409", async () => {
    const sourceId = await startRun();
    const source = await prisma.run.findUniqueOrThrow({ where: { id: sourceId } });
    const context = source.frozenContext as Record<string, unknown>;
    await prisma.run.update({
      where: { id: sourceId },
      data: { frozenContext: { ...context, rulesVersion: "rules-v0" } }
    });
    const res = await request(app).post(`/api/runs/${sourceId}/replay`).set("Cookie", cookie);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("RULES_VERSION_UNAVAILABLE");
  });
});