import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const email = `bands_${stamp}@test.local`;

let app: Express;
let prisma: PrismaClient;
let cookie = "";

const baseConfig = {
  roles: ["CEO"],
  enabledModules: ["MKT"],
  normalRatio: 0.8,
  clock: { quarters: 4, tickUnit: "week", ticksPerQuarter: 13, tickSeconds: 60 },
  initialState: { business: { BudgetPool: 1000 }, org: { "trust.CMO": 0.5 } }
};

function eventFor(versionId: string, id: string) {
  return {
    id,
    versionId,
    module: "MKT",
    kind: "decision",
    type: "normal",
    narrative: { from: "CMO", channel: "email", subject: "预算", body: "申请预算" },
    selection: { mode: "one" },
    options: [
      { id: "approve", label: "批准", interaction: "single", scoreKey: { a: 1 }, effects: { stateDeltas: { "trust.CMO": 0 } } },
      { id: "reject", label: "驳回", interaction: "single", scoreKey: { a: -1 }, effects: { stateDeltas: { "trust.CMO": 0 } } }
    ],
    responseWindowSec: 300,
    keySource: "placeholder-pending-sme"
  };
}

async function runWithLatency(versionId: string): Promise<{ timeScore: number; latency: number }> {
  const created = await request(app).post("/api/runs").set("Cookie", cookie).send({ versionId, roleKey: "CEO" });
  expect(created.status).toBe(201);
  const runId = created.body.runId as string;

  await prisma.run.update({ where: { id: runId }, data: { startedAt: new Date(Date.now() - 45_000) } });

  const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
  const deliveryId = inbox.body.items[0].delivery_id as string;

  const res = await request(app)
    .post(`/api/runs/${runId}/decisions`)
    .set("Cookie", cookie)
    .set("Idempotency-Key", `bands-${runId}`)
    .send({ delivery_id: deliveryId, interaction: "single", optionId: "approve" });

  expect(res.status).toBe(200);
  return { timeScore: res.body.timeScore, latency: res.body.scoredLatencyMs };
}

describeDb("S2.3 时间档可配：改版本配置 → 同一用时得到不同时间分", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DB!;
    process.env.JWT_SECRET = "test-secret-not-for-production";

    const appMod = await import("../app");
    const dbMod = await import("../db");
    app = appMod.createApp();
    prisma = dbMod.prisma;
    await prisma.$connect();

    await prisma.simVersion.upsert({
      where: { id: "bands-strict" },
      update: { status: "published" },
      create: {
        id: "bands-strict",
        scriptName: "严格档位",
        status: "published",
        config: { ...baseConfig, timeBands: [{ throughMs: 10_000, score: 1 }, { throughMs: 20_000, score: 0.5 }, { throughMs: null, score: 0.1 }] }
      }
    });
    await prisma.simVersion.upsert({
      where: { id: "bands-loose" },
      update: { status: "published" },
      create: {
        id: "bands-loose",
        scriptName: "宽松档位",
        status: "published",
        config: { ...baseConfig, timeBands: [{ throughMs: 60_000, score: 1 }, { throughMs: 120_000, score: 0.5 }, { throughMs: null, score: 0.1 }] }
      }
    });

    await prisma.eventDef.upsert({
      where: { id: "ev_bands_strict" },
      update: {},
      create: eventFor("bands-strict", "ev_bands_strict")
    });
    await prisma.eventDef.upsert({
      where: { id: "ev_bands_loose" },
      update: {},
      create: eventFor("bands-loose", "ev_bands_loose")
    });

    const reg = await request(app).post("/api/auth/register").send({ name: "档位", email, password });
    const raw = reg.headers["set-cookie"];
    const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
    cookie = String(list.find((item: string) => item.startsWith("token="))).split(";")[0]!;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("同样约 45 秒作答：严格档位 0.10，宽松档位 1.00", async () => {
    const strict = await runWithLatency("bands-strict");
    expect(strict.latency).toBeGreaterThanOrEqual(45_000);
    expect(strict.timeScore).toBeCloseTo(0.1, 5);

    const loose = await runWithLatency("bands-loose");
    expect(loose.timeScore).toBeCloseTo(1, 5);
  });
});
