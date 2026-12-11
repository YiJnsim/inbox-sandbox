import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";

import { requireUser } from "../auth/middleware";
import { prisma } from "../db";
import { getEnabledModules, getEventMix, getOrgConfig } from "../modules/config";
import { buildEventPlan, type EventMix, type EventPlan } from "./event-mix";
import { applyOrgInitial, normalizeOrgConfig, ownerLabels, type OrgConfig } from "../modules/org-config";
import { isFinModule } from "../modules/fin-reserved";
import { ACTIVE_MODULE_IDS, isKnownModule } from "../modules/registry";
import { DEMO_RULES_VERSION, DEMO_TIME_BANDS, type TimeBand } from "./demo-version";
import { advanceRun } from "./advance";
import { computeClock, type ClockSnapshot } from "./clock";
import { DEFAULT_COUPLING, deliveryEffFor } from "./coupling";
import { applyEffects, BudgetInsufficientError, EffectsInvalidError, type Effects } from "./effects";
import { normalizeKeyScore, rawKeyScore, timeScoreFor } from "./scoring";
import { parseStateOrThrow } from "./state-schema";

const DEMO_VERSION_ID = "demo-v1";
const RULES_VERSION = DEMO_RULES_VERSION;

const createRunSchema = z.object({
  versionId: z.string().min(1).max(128),
  roleKey: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/)
});

/** 契约：additionalProperties=false → 用 strict；本轮只投递单选事件。 */
const decisionSchema = z
  .object({
    delivery_id: z.string().min(1).max(128),
    interaction: z.literal("single"),
    optionId: z.string().min(1).max(128),
    latencyMs: z.number().int().min(0).max(9007199254740991).optional()
  })
  .strict();

interface VersionClockConfig {
  quarters: number;
  tickUnit: "week" | "month";
  ticksPerQuarter: number;
  tickSeconds: number;
}

interface FrozenContext {
  enabledModules?: string[];
  org?: OrgConfig;
  eventMix?: EventMix;
  plan?: EventPlan | null;
  versionId: string;
  rulesVersion: string;
  roleKey: string;
  seed: string;
  initialState: { business: Record<string, number>; org: Record<string, number> };
  config: VersionConfig;
}

interface VersionConfig {
  roles: string[];
  clock: VersionClockConfig;
  timeBands?: TimeBand[];
  enabledModules?: string[];
  weights?: Record<string, number>;
  channelWeights?: { key: number; state: number; time: number };
  orgPointsToState?: Record<string, number>;
  market?: { baseDemand: number; seasonality: number; noise: number; price: number };
  coupling?: { base: number; kf: number; km: number };
  crisisProbability?: number;
  initialState: { business: Record<string, number>; org: Record<string, number> };
}

interface FollowUpTrigger {
  event_def_id: string;
  delay_sec: number;
}

interface DemoOption {
  id: string;
  label: string;
  interaction: string;
  scoreKey: Record<string, number>;
  effects: unknown;
  followUpTriggers?: FollowUpTrigger[];
}

interface DemoEventRow {
  id: string;
  module: string;
  kind: string;
  type: string;
  narrative: Prisma.JsonValue;
  selection: Prisma.JsonValue;
  options: Prisma.JsonValue;
  responseWindowSec: number;
}

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

function asyncHandler(handler: Handler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res, next).catch(next);
  };
}

function configForRun(run: { frozenContext: Prisma.JsonValue | null }, fallback: VersionConfig): VersionConfig {
  const context = run.frozenContext as unknown as FrozenContext | null;
  return context?.config ?? fallback;
}

function generateSeed(): string {
  return crypto.randomBytes(8).readBigInt64BE(0).toString();
}

function toRunView(
  run: { id: string; versionId: string; roleKey: string; status: string; state: { state: Prisma.JsonValue } | null },
  config: VersionConfig,
  clock: ClockSnapshot
) {
  return {
    runId: run.id,
    versionId: run.versionId,
    roleKey: run.roleKey,
    status: run.status,
    clockConfig: config.clock,
    clock: {
      quarter: clock.quarter,
      tick: clock.tick,
      elapsedMs: clock.elapsedMs,
      nextTickAtMs: clock.nextTickAtMs,
      quarterEndsAtMs: clock.quarterEndsAtMs
    },
    state: parseStateOrThrow(run.state?.state)
  };
}

function toDeliveryView(delivery: {
  id: string;
  eventDefId: string;
  deliverySeq: number;
  deliveredAtMs: number;
  deadlineAtMs: number;
  status: string;
  eventDef: DemoEventRow;
}) {
  const options = delivery.eventDef.options as unknown as DemoOption[];
  return {
    delivery_id: delivery.id,
    event_def_id: delivery.eventDefId,
    deliverySeq: delivery.deliverySeq,
    module: delivery.eventDef.module,
    kind: delivery.eventDef.kind,
    type: delivery.eventDef.type,
    narrative: delivery.eventDef.narrative,
    deliveredAtMs: delivery.deliveredAtMs,
    deadlineAtMs: delivery.deadlineAtMs,
    status: delivery.status,
    selection: delivery.eventDef.selection,
    options: options.map((option) => ({ id: option.id, label: option.label, interaction: option.interaction }))
  };
}

export function runsRouter(): Router {
  const router = Router();

  router.use(requireUser);

  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const parsed = createRunSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: { code: "INVALID_INPUT", message: "请求格式不正确" } });
        return;
      }

      const version = await prisma.simVersion.findUnique({ where: { id: parsed.data.versionId } });
      if (!version || version.status !== "published") {
        res.status(404).json({ error: { code: "VERSION_NOT_FOUND", message: "版本不存在或未发布" } });
        return;
      }

      const config = version.config as unknown as VersionConfig;
      if (!Array.isArray(config.roles) || !config.roles.includes(parsed.data.roleKey)) {
        res.status(400).json({ error: { code: "INVALID_ROLE", message: "该角色在此剧本中不可用" } });
        return;
      }

      const user = res.locals.user as { id: string };

      const initialState = config.initialState as unknown as {
        business: Record<string, number>;
        org: Record<string, number>;
      };
      const coupling = config.coupling ?? DEFAULT_COUPLING;
      const orgConfig = await getOrgConfig(prisma, version.id);
      const initialOrg = applyOrgInitial(initialState.org, orgConfig);
      const stateWithEff = {
        business: {
          ...initialState.business,
          DeliveryEff: deliveryEffFor({ ...initialState, org: initialOrg }, coupling)
        },
        org: initialOrg
      };

      const enabledModules = await getEnabledModules(prisma, version.id);
      const eventDefs = await prisma.eventDef.findMany({ where: { versionId: version.id } });
      const eventMix = await getEventMix(prisma, version.id);
      const seed = generateSeed();
      const plan = buildEventPlan(eventDefs, eventMix, enabledModules, seed);
      const eventModules = eventDefs.map((item) => ({ module: item.module }));
      const unknownModules = eventModules.map((item) => item.module).filter((module) => !isKnownModule(module));
      if (unknownModules.length > 0) {
        res.status(400).json({ error: { code: "INVALID_MODULE_CONFIG", message: "事件归属了未注册的模块" } });
        return;
      }
      if (eventModules.some((item) => isFinModule(item.module))) {
        res.status(400).json({ error: { code: "FIN_MODULE_RESERVED", message: "FIN 仅为预留接口，不能承载事件" } });
        return;
      }

      const frozenContext: FrozenContext = {
        versionId: version.id,
        rulesVersion: RULES_VERSION,
        roleKey: parsed.data.roleKey,
        seed,
        enabledModules,
        org: orgConfig,
        eventMix,
        plan,
        initialState: stateWithEff,
        config
      };

      const run = await prisma.run.create({
        data: {
          versionId: version.id,
          userId: user.id,
          roleKey: parsed.data.roleKey,
          seed,
          rulesVersion: RULES_VERSION,
          market: { demand: 0, lastTick: 0, lastRevenue: 0 } as unknown as Prisma.InputJsonValue,
          frozenContext: frozenContext as unknown as Prisma.InputJsonValue,
          state: { create: { state: stateWithEff as unknown as Prisma.InputJsonValue } }
        },
        include: { state: true }
      });

      res.status(201).json(toRunView(run, config, computeClock(run.startedAt, config.clock)));
    })
  );

  router.get(
    "/:runId/inbox",
    asyncHandler(async (req, res) => {
      const user = res.locals.user as { id: string };
      const run = await prisma.run.findFirst({ where: { id: req.params.runId, userId: user.id } });
      if (!run) {
        res.status(404).json({ error: { code: "RUN_NOT_FOUND", message: "对局不存在" } });
        return;
      }

      const version = await prisma.simVersion.findUnique({ where: { id: run.versionId } });
      const versionConfig = configForRun(run, version?.config as unknown as VersionConfig);
      if (versionConfig?.clock) {
        await advanceRun(prisma, run, versionConfig);
      }

      const deliveries = await prisma.delivery.findMany({
        where: { runId: run.id },
        include: { eventDef: true },
        orderBy: { deliverySeq: "asc" }
      });

      res.status(200).json({ items: deliveries.map(toDeliveryView) });
    })
  );

  router.get(
    "/:runId/org",
    asyncHandler(async (req, res) => {
      const user = res.locals.user as { id: string };
      const run = await prisma.run.findFirst({ where: { id: req.params.runId, userId: user.id } });
      if (!run) {
        res.status(404).json({ error: { code: "RUN_NOT_FOUND", message: "对局不存在" } });
        return;
      }
      const context = run.frozenContext as unknown as FrozenContext | null;
      const org = normalizeOrgConfig(context?.org);
      res.status(200).json({ labels: ownerLabels(org), departments: org.departments });
    })
  );

  router.post(
    "/:runId/decisions",
    asyncHandler(async (req, res) => {
      const user = res.locals.user as { id: string };
      const idempotencyKey = req.header("Idempotency-Key");
      const keyCheck = z.string().min(1).max(128).safeParse(idempotencyKey);
      if (!keyCheck.success) {
        res.status(400).json({ error: { code: "MISSING_IDEMPOTENCY_KEY", message: "缺少 Idempotency-Key 请求头" } });
        return;
      }

      const parsed = decisionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: { code: "INVALID_INPUT", message: "作答格式不符合契约" } });
        return;
      }

      const run = await prisma.run.findFirst({
        where: { id: req.params.runId, userId: user.id },
        include: { state: true }
      });
      if (!run) {
        res.status(404).json({ error: { code: "RUN_NOT_FOUND", message: "对局不存在" } });
        return;
      }

      const versionRow = await prisma.simVersion.findUnique({ where: { id: run.versionId } });
      const versionConfig = configForRun(run, versionRow?.config as unknown as VersionConfig);
      const advanced = versionConfig?.clock ? await advanceRun(prisma, run, versionConfig) : null;
      if (advanced?.run.status === "finished") {
        res.status(409).json({ error: { code: "RUN_FINISHED", message: "对局已结束，不能再作答" } });
        return;
      }
      const activeElapsedMs = advanced
        ? advanced.clock.elapsedMs
        : Math.max(0, Date.now() - run.startedAt.getTime());

      const payloadHash = crypto
        .createHash("sha256")
        .update(JSON.stringify({ delivery_id: parsed.data.delivery_id, interaction: parsed.data.interaction, optionId: parsed.data.optionId }))
        .digest("hex");

      const existingKey = await prisma.idempotencyKey.findUnique({
        where: { runId_key: { runId: run.id, key: keyCheck.data } },
        include: { decision: true }
      });
      if (existingKey) {
        if (existingKey.payloadHash !== payloadHash) {
          res.status(409).json({ error: { code: "IDEMPOTENCY_CONFLICT", message: "同一幂等键对应了不同的作答内容" } });
          return;
        }
        res.status(200).json(receiptOf(existingKey.decision));
        return;
      }

      const delivery = await prisma.delivery.findFirst({
        where: { id: parsed.data.delivery_id, runId: run.id },
        include: { eventDef: true }
      });
      if (!delivery) {
        res.status(404).json({ error: { code: "DELIVERY_NOT_FOUND", message: "投递实例不存在" } });
        return;
      }
      if (delivery.status === "expired") {
        res.status(409).json({ error: { code: "EXPIRED", message: "该决策已超过作答时限" } });
        return;
      }
      if (delivery.status !== "pending") {
        res.status(409).json({ error: { code: "ALREADY_ANSWERED", message: "该决策已作答" } });
        return;
      }

      const acceptedAtMs = activeElapsedMs;
      if (acceptedAtMs >= delivery.deadlineAtMs) {
        await prisma.delivery.update({ where: { id: delivery.id }, data: { status: "expired" } });
        res.status(409).json({ error: { code: "EXPIRED", message: "该决策已超过作答时限" } });
        return;
      }

      const options = delivery.eventDef.options as unknown as DemoOption[];
      const option = options.find((item) => item.id === parsed.data.optionId);
      if (!option) {
        res.status(400).json({ error: { code: "INVALID_OPTION", message: "选项不属于该决策" } });
        return;
      }

      const rawScores = options.map((item) => rawKeyScore(item.scoreKey));
      const raw = rawKeyScore(option.scoreKey);
      const keyScore = normalizeKeyScore(raw, rawScores);
      const bands = versionConfig?.timeBands ?? DEMO_TIME_BANDS;
      const pointsToState = versionConfig?.orgPointsToState;
      const scoredLatencyMs = Math.max(0, acceptedAtMs - delivery.deliveredAtMs);
      const timeScore = timeScoreFor(scoredLatencyMs, bands);

      try {
        const decision = await runSerializable(() =>
          prisma.$transaction(async (tx) => {
          const claimed = await tx.delivery.updateMany({
            where: { id: delivery.id, status: "pending" },
            data: { status: "answered" }
          });
          if (claimed.count === 0) throw new AlreadyAnsweredError();

          const stateRow = await tx.runState.findUnique({ where: { runId: run.id } });
          const currentState = parseStateOrThrow(stateRow?.state);
          const newState = applyEffects(currentState, option.effects as Effects, pointsToState);

          const updatedRun = await tx.run.update({ where: { id: run.id }, data: { inputSeq: { increment: 1 } } });

          const created = await tx.decision.create({
            data: {
              runId: run.id,
              deliveryId: delivery.id,
              inputSeq: updatedRun.inputSeq,
              interaction: parsed.data.interaction,
              optionId: option.id,
              acceptedAtMs,
              scoredLatencyMs,
              keyRaw: raw,
              keyScore,
              timeScore,
              newState: newState as unknown as Prisma.InputJsonValue,
              clientLatencyMs: parsed.data.latencyMs ?? null
            }
          });

          await tx.runState.update({
            where: { runId: run.id },
            data: { state: newState as unknown as Prisma.InputJsonValue }
          });

          await tx.stateSnapshot.create({
            data: {
              runId: run.id,
              inputSeq: updatedRun.inputSeq,
              state: newState as unknown as Prisma.InputJsonValue
            }
          });

          await tx.idempotencyKey.create({
            data: { runId: run.id, key: keyCheck.data, payloadHash, decisionId: created.id }
          });

          // 分支后续：从服务端接受作答起算，按 delay_sec 排队投递
          const followUps = option.followUpTriggers ?? [];
          if (followUps.length > 0) {
            await tx.scheduledTrigger.createMany({
              data: followUps.map((followUp) => ({
                runId: run.id,
                eventDefId: followUp.event_def_id,
                dueAtMs: acceptedAtMs + Math.max(0, followUp.delay_sec) * 1000,
                sourceDeliveryId: delivery.id,
                status: "pending"
              })),
              skipDuplicates: true
            });
          }

            return created;
          }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
        );

        res.status(200).json(receiptOf(decision));
      } catch (error) {
        if (error instanceof AlreadyAnsweredError) {
          res.status(409).json({ error: { code: "ALREADY_ANSWERED", message: "该决策已作答" } });
          return;
        }
        if (error instanceof BudgetInsufficientError) {
          res.status(409).json({ error: { code: "INSUFFICIENT_BUDGET", message: "预算不足，整笔决策未提交" } });
          return;
        }
        if (error instanceof EffectsInvalidError) {
          console.error("[server] invalid effects definition:", error.message);
          res.status(500).json({ error: { code: "EFFECTS_INVALID", message: "选项效果定义不符合契约" } });
          return;
        }
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const raced = await prisma.idempotencyKey.findUnique({
            where: { runId_key: { runId: run.id, key: keyCheck.data } },
            include: { decision: true }
          });
          if (raced && raced.payloadHash === payloadHash) {
            res.status(200).json(receiptOf(raced.decision));
            return;
          }
          res.status(409).json({ error: { code: "ALREADY_ANSWERED", message: "该决策已作答" } });
          return;
        }
        throw error;
      }
    })
  );

  router.get(
    "/:runId/decisions",
    asyncHandler(async (req, res) => {
      const user = res.locals.user as { id: string };
      const run = await prisma.run.findFirst({ where: { id: req.params.runId, userId: user.id } });
      if (!run) {
        res.status(404).json({ error: { code: "RUN_NOT_FOUND", message: "对局不存在" } });
        return;
      }

      const decisions = await prisma.decision.findMany({
        where: { runId: run.id },
        orderBy: { inputSeq: "asc" }
      });

      res.status(200).json({
        items: decisions.map((decision) => ({
          delivery_id: decision.deliveryId,
          inputSeq: decision.inputSeq,
          optionId: decision.optionId,
          acceptedAtMs: decision.acceptedAtMs,
          scoredLatencyMs: decision.scoredLatencyMs,
          keyScore: decision.keyScore,
          timeScore: decision.timeScore
        }))
      });
    })
  );

  router.post(
    "/:runId/replay",
    asyncHandler(async (req, res) => {
      const user = res.locals.user as { id: string };
      const source = await prisma.run.findFirst({ where: { id: req.params.runId, userId: user.id } });
      if (!source) {
        res.status(404).json({ error: { code: "RUN_NOT_FOUND", message: "对局不存在" } });
        return;
      }

      const context = source.frozenContext as unknown as FrozenContext | null;
      if (!context || !context.config) {
        res.status(409).json({ error: { code: "REPLAY_CONTEXT_UNAVAILABLE", message: "该对局没有可用的冻结开局上下文" } });
        return;
      }

      if (context.rulesVersion !== RULES_VERSION) {
        res.status(409).json({ error: { code: "RULES_VERSION_UNAVAILABLE", message: "该对局的规则版本不可用，不能回退到当前规则" } });
        return;
      }

      const version = await prisma.simVersion.findUnique({ where: { id: context.versionId } });
      const eventCount = version ? await prisma.eventDef.count({ where: { versionId: context.versionId } }) : 0;
      if (!version || eventCount === 0) {
        res.status(409).json({ error: { code: "REPLAY_CONTEXT_UNAVAILABLE", message: "该对局的冻结剧本不可用" } });
        return;
      }

      const state = parseStateOrThrow(context.initialState);

      const run = await prisma.run.create({
        data: {
          versionId: context.versionId,
          userId: user.id,
          roleKey: context.roleKey,
          seed: context.seed,
          rulesVersion: context.rulesVersion,
          market: { demand: 0, lastTick: 0, lastRevenue: 0 } as unknown as Prisma.InputJsonValue,
          frozenContext: context as unknown as Prisma.InputJsonValue,
          state: { create: { state: state as unknown as Prisma.InputJsonValue } }
        },
        include: { state: true }
      });

      res.status(201).json(toRunView(run, context.config, computeClock(run.startedAt, context.config.clock)));
    })
  );

  router.get(
    "/:runId/report",
    asyncHandler(async (req, res) => {
      const user = res.locals.user as { id: string };
      const run = await prisma.run.findFirst({
        where: { id: req.params.runId, userId: user.id },
        include: {
          version: true,
          decisions: {
            include: { delivery: { include: { eventDef: true } } }
          }
        }
      });

      if (!run) {
        res.status(404).json({ error: { code: "RUN_NOT_FOUND", message: "对局不存在" } });
        return;
      }

      const config = run.version.config as unknown as VersionConfig;
      const enabled = config.enabledModules ?? ["MKT", "OPS", "RND", "HR"];
      const weights = config.weights ?? {};
      const weightSum = enabled.reduce((sum, moduleKey) => sum + (weights[moduleKey] ?? 0), 0);

      const mean = (values: number[]): number | null =>
        values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;

      const modules = enabled.map((moduleKey) => {
        const decided = run.decisions.filter((decision) => decision.delivery.eventDef.module === moduleKey);
        return {
          module: moduleKey,
          normalizedWeight: weightSum > 0 ? (weights[moduleKey] ?? 0) / weightSum : 0,
          keyScore: mean(decided.map((decision) => decision.keyScore)),
          stateScore: null,
          timeScore: mean(decided.map((decision) => decision.timeScore)),
          total: null
        };
      });

      // 契约：状态通道未接入 → 模块分与总分不可计算，报告为 provisional，total 必须为 null。
      res.status(200).json({
        runId: run.id,
        status: "provisional",
        total: null,
        modules
      });
    })
  );

  router.get(
    "/:runId",
    asyncHandler(async (req, res) => {
      const user = res.locals.user as { id: string };
      const run = await prisma.run.findFirst({
        where: { id: req.params.runId, userId: user.id },
        include: { state: true, version: true }
      });

      if (!run) {
        res.status(404).json({ error: { code: "RUN_NOT_FOUND", message: "对局不存在" } });
        return;
      }

      const versionConfig = configForRun(run, run.version.config as unknown as VersionConfig);
      const advanced = await advanceRun(prisma, run, versionConfig);
      // 推进可能改写了状态（营收/市场），重新读取后再返回，避免把旧状态发给客户端
      const refreshed = await prisma.run.findUniqueOrThrow({ where: { id: run.id }, include: { state: true } });
      res.status(200).json(toRunView({ ...refreshed, status: advanced.run.status }, versionConfig, advanced.clock));
    })
  );

  return router;

}

class AlreadyAnsweredError extends Error {}

async function runSerializable<T>(operation: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034" && attempt < 2) {
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

function receiptOf(decision: {
  deliveryId: string;
  inputSeq: number;
  acceptedAtMs: number;
  scoredLatencyMs: number;
  keyScore: number;
  timeScore: number;
  newState: Prisma.JsonValue;
}) {
  return {
    delivery_id: decision.deliveryId,
    inputSeq: decision.inputSeq,
    acceptedAtMs: decision.acceptedAtMs,
    scoredLatencyMs: decision.scoredLatencyMs,
    keyScore: decision.keyScore,
    timeScore: decision.timeScore,
    newState: decision.newState
  };
}

export { DEMO_VERSION_ID, RULES_VERSION };