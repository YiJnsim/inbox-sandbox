export interface CouplingConfig {
  base: number;
  kf: number;
  km: number;
}

export const DEFAULT_COUPLING: CouplingConfig = { base: 1, kf: 1.2, km: 0.3 };

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * 交付效率 = base × (1 − kf × 平均摩擦) × (1 + km × 运营士气)。
 * 系数为占位值，待 SME 校准（D3）。结果截断到 [0,1]。
 */
export function deliveryEffFor(
  state: { business: Record<string, number>; org: Record<string, number> },
  coupling: CouplingConfig
): number {
  const frictions = Object.entries(state.org)
    .filter(([key]) => key.startsWith("friction."))
    .map(([, value]) => value);
  const avgFriction = frictions.length > 0 ? frictions.reduce((sum, value) => sum + value, 0) / frictions.length : 0;
  const moraleOps = state.org["morale.OPS"] ?? 0.5;
  return clamp01(coupling.base * (1 - coupling.kf * avgFriction) * (1 + coupling.km * moraleOps));
}
