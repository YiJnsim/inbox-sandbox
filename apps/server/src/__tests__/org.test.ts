import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const email = `org_${stamp}@test.local`;
const VERSION = "org-test-v1";

let app: Express;
let prisma: PrismaClient;
let cookie = "";

function cookieOf(res: request.Response): string {
  const raw = res.headers["set-cookie"];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const token = list.find((item: string) => item.startsWith("token="));
  if (!token) throw new Error("未拿到 Cookie");
  return token.split(";")[0]!;
}

const ORG = {
  departments: { MKT: "销售中心", OPS: "运营", RND: "研发", HR: "人力" },
  initial: {
    trust: { MKT: 0.9, OPS: 0.5, RND: 0.5, HR: 0.5 },
    morale: { MKT: 0.8, OPS: 0.6, RND: 0.6, HR: 0.6 },
    friction: { "RND.OPS": 0.4 }
  }
};

async function saveOrg(org: unknown) {
  return request(app).put(`/api/modules/author/${VERSION}`).set("Cookie", cookie).send({ org });
}

async function startRun(): Promise<string> {
  const res = await request(app).post("/api/runs").set("Cookie", cookie).send({ versionId: VERSION, roleKey: "CEO" });
  expect(res.status).toBe(201);
  return res.body.runId as string;
}

describeDb("S4.3 自定义组织：显示名与初值可配、开局冻结", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DB!;
    process.env.JWT_SECRET = "test-secret-not-for-production";

    const appMod = await import("../app");
    const dbMod = await import("../db");

    app = appMod.createApp();
    prisma = dbMod.prisma;
    await prisma.$connect();

    const config = {
      roles: ["CEO"],
      clock: { quarters: 1, tickUnit: "week", ticksPerQuarter: 6, tickSeconds: 60 },
      initialState: {
        business: { BudgetPool: 1000, Revenue: 0, Cost: 0, Share: 0.2, DeliveryEff: 1, Sentiment: 0.5 },
        org: {
          "trust.CMO": 0.5,
          "trust.COO": 0.5,
          "trust.CTO": 0.5,
          "trust.HRD": 0.5,
          "morale.MKT": 0.55,
          "morale.OPS": 0.6,
          "morale.RND": 0.6,
          "morale.HR": 0.6,
          "friction.RND.OPS": 0.2
        }
      }
    };
    await prisma.simVersion.upsert({
      where: { id: VERSION },
      update: { config },
      create: { id: VERSION, scriptName: "组织测试", status: "published", config }
    });

    const event = {
      versionId: VERSION,
      module: "MKT",
      kind: "decision",
      type: "normal",
      narrative: { from: "CMO", channel: "email", subject: "组织事件", body: "测试" },
      selection: { mode: "one" },
      options: [{ id: "ok", label: "好", interaction: "single", scoreKey: { a: 1 }, effects: {} }],
      trigger: { kind: "start", delay_sec: 0 },
      responseWindowSec: 300,
      keySource: "placeholder-pending-sme"
    };
    await prisma.eventDef.upsert({ where: { id: "org_event" }, update: event, create: { id: "org_event", ...event } });

    const reg = await request(app).post("/api/auth/register").send({ name: "组织", email, password });
    cookie = cookieOf(reg);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("组织初值与显示名写入新对局，并可通过 /org 读取", async () => {
    expect((await saveOrg(ORG)).status).toBe(200);

    const runId = await startRun();
    const view = await request(app).get(`/api/runs/${runId}`).set("Cookie", cookie);
    expect(view.body.state.org["trust.CMO"]).toBeCloseTo(0.9, 5);
    expect(view.body.state.org["morale.MKT"]).toBeCloseTo(0.8, 5);
    expect(view.body.state.org["friction.RND.OPS"]).toBeCloseTo(0.4, 5);

    const org = await request(app).get(`/api/runs/${runId}/org`).set("Cookie", cookie);
    expect(org.body.labels.CMO).toBe("销售中心");
    expect(org.body.labels.MKT).toBe("销售中心");
    expect(org.body.departments.MKT).toBe("销售中心");
  });

  it("改配置不影响已开对局；复盘沿用开局组织", async () => {
    const runId = await startRun();

    const defaults = {
      departments: { MKT: "市场", OPS: "运营", RND: "研发", HR: "人力" },
      initial: {
        trust: { MKT: 0.5, OPS: 0.5, RND: 0.5, HR: 0.5 },
        morale: { MKT: 0.55, OPS: 0.6, RND: 0.6, HR: 0.6 },
        friction: { "RND.OPS": 0.2 }
      }
    };
    expect((await saveOrg(defaults)).status).toBe(200);

    const frozen = await request(app).get(`/api/runs/${runId}/org`).set("Cookie", cookie);
    expect(frozen.body.labels.CMO).toBe("销售中心");

    const replay = await request(app).post(`/api/runs/${runId}/replay`).set("Cookie", cookie);
    expect(replay.status).toBe(201);
    const replayOrg = await request(app).get(`/api/runs/${replay.body.runId}/org`).set("Cookie", cookie);
    expect(replayOrg.body.labels.CMO).toBe("销售中心");
  });

  it("组织名必须非空，数值必须在 0–1", async () => {
    const badName = await saveOrg({ ...ORG, departments: { ...ORG.departments, MKT: "   " } });
    expect(badName.status).toBe(400);

    const badValue = await saveOrg({
      ...ORG,
      initial: { ...ORG.initial, trust: { ...ORG.initial.trust, MKT: 1.5 } }
    });
    expect(badValue.status).toBe(400);
  });
});