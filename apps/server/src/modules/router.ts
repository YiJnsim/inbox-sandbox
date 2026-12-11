import { Router } from "express";
import { z } from "zod";

import { requireUser } from "../auth/middleware";
import { prisma } from "../db";
import { getEnabledModules, getEventMix, getOrgConfig, setEnabledModules, setEventMix, setOrgConfig } from "./config";
import { DEFAULT_ORG_CONFIG, orgConfigSchema } from "./org-config";
import { ACTIVE_MODULE_IDS, MODULE_REGISTRY } from "./registry";

const enabledSchema = z.object({
  enabledModules: z.array(z.string()).max(8).optional(),
  org: orgConfigSchema.optional(),
  eventMix: z
    .object({ enabled: z.boolean(), eventsPerRun: z.number(), macroShare: z.number() })
    .optional()
});

export function modulesRouter(): Router {
  const router = Router();

  // 契约：GET /api/modules → ModuleManifest[]
  router.get("/", requireUser, (_req, res) => {
    res.status(200).json(MODULE_REGISTRY);
  });

  // 赛前配置（教师端，非契约）：按版本读写启用模块
  router.get("/author/:versionId", requireUser, async (req, res) => {
    const version = await prisma.simVersion.findUnique({ where: { id: req.params.versionId } });
    if (!version) {
      res.status(404).json({ error: { code: "VERSION_NOT_FOUND", message: "剧本版本不存在" } });
      return;
    }
    const enabledModules = await getEnabledModules(prisma, version.id);
    const org = await getOrgConfig(prisma, version.id);
    const eventMix = await getEventMix(prisma, version.id);
    res.status(200).json({ versionId: version.id, enabledModules, org, defaultOrg: DEFAULT_ORG_CONFIG, eventMix, modules: MODULE_REGISTRY });
  });

  router.put("/author/:versionId", requireUser, async (req, res) => {
    const parsed = enabledSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: "INVALID_MODULE_CONFIG", message: "模块配置不合法" } });
      return;
    }
    const requested = parsed.data.enabledModules;
    if (requested) {
      const unknown = requested.filter((id) => !ACTIVE_MODULE_IDS.includes(id));
      if (unknown.length > 0) {
        res.status(400).json({ error: { code: "INVALID_MODULE_CONFIG", message: `模块不可启用：${unknown.join(", ")}` } });
        return;
      }
    }
    const version = await prisma.simVersion.findUnique({ where: { id: req.params.versionId } });
    if (!version) {
      res.status(404).json({ error: { code: "VERSION_NOT_FOUND", message: "剧本版本不存在" } });
      return;
    }
    if (!requested && !parsed.data.org && !parsed.data.eventMix) {
      res.status(400).json({ error: { code: "INVALID_MODULE_CONFIG", message: "没有需要保存的配置" } });
      return;
    }
    const enabledModules = requested ? await setEnabledModules(prisma, version.id, requested) : await getEnabledModules(prisma, version.id);
    const org = parsed.data.org ? await setOrgConfig(prisma, version.id, parsed.data.org) : await getOrgConfig(prisma, version.id);
    const eventMix = parsed.data.eventMix ? await setEventMix(prisma, version.id, parsed.data.eventMix) : await getEventMix(prisma, version.id);
    res.status(200).json({ versionId: version.id, enabledModules, org, eventMix });
  });

  return router;
}