import type { PrismaClient } from "@prisma/client";

import { DEFAULT_ORG_CONFIG, normalizeOrgConfig, type OrgConfig } from "./org-config";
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
export async function getOrgConfig(prisma: PrismaClient, versionId: string): Promise<OrgConfig> {
  const row = await prisma.versionModuleConfig.findUnique({ where: { versionId } });
  return normalizeOrgConfig(row?.orgConfig ?? DEFAULT_ORG_CONFIG);
}

export async function setOrgConfig(prisma: PrismaClient, versionId: string, org: OrgConfig): Promise<OrgConfig> {
  const row = await prisma.versionModuleConfig.upsert({
    where: { versionId },
    update: { orgConfig: org },
    create: { versionId, enabledModules: [...DEFAULT_ENABLED_MODULES], orgConfig: org }
  });
  return normalizeOrgConfig(row.orgConfig);
}
