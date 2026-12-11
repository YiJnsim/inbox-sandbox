import { z } from "zod";

export const ORG_MODULE_IDS = ["MKT", "OPS", "RND", "HR"] as const;
export type OrgModuleId = (typeof ORG_MODULE_IDS)[number];

/** 部门 → 状态 owner 键 */
export const OWNER_BY_MODULE: Record<OrgModuleId, string> = {
  MKT: "CMO",
  OPS: "COO",
  RND: "CTO",
  HR: "HRD"
};

export const DEFAULT_ORG_CONFIG = {
  departments: { MKT: "市场", OPS: "运营", RND: "研发", HR: "人力" },
  initial: {
    trust: { MKT: 0.5, OPS: 0.5, RND: 0.5, HR: 0.5 },
    morale: { MKT: 0.55, OPS: 0.6, RND: 0.6, HR: 0.6 },
    friction: { "RND.OPS": 0.2 }
  }
};

const nameSchema = z.string().trim().min(1).max(20);
const normalized = z.number().min(0).max(1);

export const orgConfigSchema = z.object({
  departments: z.object({
    MKT: nameSchema,
    OPS: nameSchema,
    RND: nameSchema,
    HR: nameSchema
  }),
  initial: z.object({
    trust: z.object({ MKT: normalized, OPS: normalized, RND: normalized, HR: normalized }),
    morale: z.object({ MKT: normalized, OPS: normalized, RND: normalized, HR: normalized }),
    friction: z.record(z.string(), normalized)
  })
});

export type OrgConfig = z.infer<typeof orgConfigSchema>;

export function normalizeOrgConfig(input: unknown): OrgConfig {
  const parsed = orgConfigSchema.safeParse(input);
  if (parsed.success) return parsed.data;
  return DEFAULT_ORG_CONFIG as OrgConfig;
}

/** 把组织配置映射到状态初值（只覆盖已存在的键，避免凭空造状态）。 */
export function applyOrgInitial(
  org: Record<string, number>,
  config: OrgConfig
): Record<string, number> {
  const next = { ...org };
  for (const module of ORG_MODULE_IDS) {
    const trustKey = `trust.${OWNER_BY_MODULE[module]}`;
    if (trustKey in next) next[trustKey] = config.initial.trust[module];
    const moraleKey = `morale.${module}`;
    if (moraleKey in next) next[moraleKey] = config.initial.morale[module];
  }
  for (const [edge, value] of Object.entries(config.initial.friction)) {
    const key = `friction.${edge}`;
    if (key in next) next[key] = value;
  }
  return next;
}

/** 给状态面板用的显示名（按 owner 键）。 */
export function ownerLabels(config: OrgConfig): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const module of ORG_MODULE_IDS) {
    labels[OWNER_BY_MODULE[module]] = config.departments[module];
    labels[module] = config.departments[module];
  }
  return labels;
}
