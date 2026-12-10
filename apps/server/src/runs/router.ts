import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";

import { requireUser } from "../auth/middleware";
import { prisma } from "../db";
import { DEMO_RULES_VERSION } from "./demo-version";

const DEMO_VERSION_ID = "demo-v1";
const RULES_VERSION = DEMO_RULES_VERSION;
const ROLE_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

const createRunSchema = z.object({
  versionId: z.string().min(1).max(128),
  roleKey: z.string().regex(ROLE_KEY_PATTERN)
});

interface VersionClockConfig {
  quarters: number;
  tickUnit: "week" | "month";
  ticksPerQuarter: number;
  tickSeconds: number;
}

interface VersionConfig {
  roles: string[];
  clock: VersionClockConfig;
  initialState: { business: Record<string, number>; org: Record<string, number> };
}

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

function asyncHandler(handler: Handler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res, next).catch(next);
  };
}

function generateSeed(): string {
  return crypto.randomBytes(8).readBigInt64BE(0).toString();
}

function toRunView(
  run: { id: string; versionId: string; roleKey: string; status: string; state: { state: Prisma.JsonValue } | null },
  config: VersionConfig
) {
  const { clock } = config;
  return {
    runId: run.id,
    versionId: run.versionId,
    roleKey: run.roleKey,
    status: run.status,
    clockConfig: clock,
    clock: {
      quarter: 1,
      tick: 0,
      elapsedMs: 0,
      nextTickAtMs: clock.tickSeconds * 1000,
      quarterEndsAtMs: clock.ticksPerQuarter * clock.tickSeconds * 1000
    },
    state: run.state?.state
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

      const run = await prisma.run.create({
        data: {
          versionId: version.id,
          userId: user.id,
          roleKey: parsed.data.roleKey,
          seed: generateSeed(),
          rulesVersion: RULES_VERSION,
          state: { create: { state: config.initialState as unknown as Prisma.InputJsonValue } }
        },
        include: { state: true }
      });

      res.status(201).json(toRunView(run, config));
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

      res.status(200).json(toRunView(run, run.version.config as unknown as VersionConfig));
    })
  );

  return router;
}

export { DEMO_VERSION_ID, RULES_VERSION };