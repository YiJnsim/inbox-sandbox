import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { parseStateOrThrow, stateSchema, StateInvalidError } from "../runs/state-schema";

const validState = {
  business: { BudgetPool: 1000, Share: 0.2, DeliveryEff: 1, "budget.RND": 300 },
  org: { "trust.CMO": 0.5, "morale.OPS": 0.6, "friction.RND.OPS": 0.2, TechDebt: 0.3, mediaRelation: 0.5 }
};

describe("S3.1 状态契约校验（纯函数）", () => {
  it("合法双层状态通过", () => {
    expect(stateSchema.safeParse(validState).success).toBe(true);
  });

  it("缺少 BudgetPool 拒绝", () => {
    expect(stateSchema.safeParse({ business: { Share: 0.2 }, org: {} }).success).toBe(false);
  });

  it("组织值越界 [0,1] 拒绝", () => {
    const tooHigh = { ...validState, org: { ...validState.org, "trust.CMO": 1.2 } };
    const negative = { ...validState, org: { ...validState.org, "morale.OPS": -0.1 } };
    expect(stateSchema.safeParse(tooHigh).success).toBe(false);
    expect(stateSchema.safeParse(negative).success).toBe(false);
  });

  it("业务归一化字段越界拒绝、未知键拒绝、非法组织键拒绝", () => {
    expect(stateSchema.safeParse({ ...validState, business: { ...validState.business, Share: 1.5 } }).success).toBe(false);
    expect(stateSchema.safeParse({ ...validState, business: { ...validState.business, Cash: 10 } }).success).toBe(false);
    expect(stateSchema.safeParse({ ...validState, org: { ...validState.org, "Trust.CMO": 0.5 } }).success).toBe(false);
  });

  it("parseStateOrThrow 抛出带细节的 StateInvalidError", () => {
    expect(() => parseStateOrThrow({ business: {} })).toThrow(StateInvalidError);
  });
});

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;
const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

let app: Express;
let prisma: PrismaClient;
let cookie = "";
let demoId = "";

describeDb("S3.1 服务端闸门：脏状态不返回给客户端", () => {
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

    const reg = await request(app)
      .post("/api/auth/register")
      .send({ name: "状态", email: `state_${stamp}@test.local`, password: "Passw0rd!123" });
    const raw = reg.headers["set-cookie"];
    const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
    cookie = String(list.find((item: string) => item.startsWith("token="))).split(";")[0]!;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("正常对局：GET 返回合规 state", async () => {
    const created = await request(app).post("/api/runs").set("Cookie", cookie).send({ versionId: demoId, roleKey: "CEO" });
    expect(created.status).toBe(201);
    expect(created.body.state.business.BudgetPool).toBe(1000);

    const read = await request(app).get(`/api/runs/${created.body.runId}`).set("Cookie", cookie);
    expect(read.status).toBe(200);
  });

  it("状态被写坏（组织值越界）：GET 返回 500 STATE_INVALID，不把脏数据上屏", async () => {
    const created = await request(app).post("/api/runs").set("Cookie", cookie).send({ versionId: demoId, roleKey: "CEO" });
    const runId = created.body.runId as string;

    await prisma.runState.update({
      where: { runId },
      data: { state: { business: { BudgetPool: 1000 }, org: { "trust.CMO": 3 } } }
    });

    const read = await request(app).get(`/api/runs/${runId}`).set("Cookie", cookie);
    expect(read.status).toBe(500);
    expect(read.body.error.code).toBe("STATE_INVALID");
  });
});