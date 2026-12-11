import type { PrismaClient } from "@prisma/client";

import { ACTIVE_MODULE_IDS, DEFAULT_ENABLED_MODULES } from "./registry";

export async function getEnabledModules(prisma: PrismaClient, versionId: string): Promise<string[]> {
  const row = await prisma.versionModuleConfig.findUnique({ where: { versionId } });
  if (!row) return [...DEFAULT_ENABLED_MODULES];
  return row.enabledModules.filter((id) => ACTIVE_MODULE_IDS.includes(id));
}

export async function setEnabledModules(prisma: PrismaClient, versionId: string, enabled: string[]): Promise<string[]> {
  const cleaned = [...new Set(enabled)].filter((id) => ACTIVE_MODULE_IDS.includes(id));
  const row = await prisma.versionModuleConfig.upsert({
    where: { versionId },
    update: { enabledModules: cleaned },
    create: { versionId, enabledModules: cleaned }
  });
  return row.enabledModules;
}
