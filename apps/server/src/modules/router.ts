import { Router } from "express";
import { z } from "zod";

import { requireUser } from "../auth/middleware";
import { prisma } from "../db";
import { getEnabledModules, setEnabledModules } from "./config";
import { ACTIVE_MODULE_IDS, MODULE_REGISTRY } from "./registry";

const enabledSchema = z.object({
  enabledModules: z.array(z.string()).max(8)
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
    res.status(200).json({ versionId: version.id, enabledModules, modules: MODULE_REGISTRY });
  });

  router.put("/author/:versionId", requireUser, async (req, res) => {
    const parsed = enabledSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: "INVALID_MODULE_CONFIG", message: "模块配置不合法" } });
      return;
    }
    const unknown = parsed.data.enabledModules.filter((id) => !ACTIVE_MODULE_IDS.includes(id));
    if (unknown.length > 0) {
      res.status(400).json({ error: { code: "INVALID_MODULE_CONFIG", message: `模块不可启用：${unknown.join(", ")}` } });
      return;
    }
    const version = await prisma.simVersion.findUnique({ where: { id: req.params.versionId } });
    if (!version) {
      res.status(404).json({ error: { code: "VERSION_NOT_FOUND", message: "剧本版本不存在" } });
      return;
    }
    const enabledModules = await setEnabledModules(prisma, version.id, parsed.data.enabledModules);
    res.status(200).json({ versionId: version.id, enabledModules });
  });

  return router;
}
