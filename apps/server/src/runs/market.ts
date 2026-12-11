import crypto from "node:crypto";

export interface MarketConfig {
  baseDemand: number;
  seasonality: number;
  noise: number;
  price: number;
}

export interface MarketSnapshot {
  demand: number;
  lastTick: number;
  lastRevenue: number;
}

export const DEFAULT_MARKET: MarketConfig = { baseDemand: 1000, seasonality: 0.25, noise: 0.1, price: 0.5 };

/** 确定性噪声：只依赖 (种子, tick)，不引入外部随机源，可复现。 */
export function hashUnit(seed: string, key: string | number): number {
  const digest = crypto.createHash("sha256").update(`${seed}:${key}`).digest();
  return digest.readUInt32BE(0) / 0x1_0000_0000;
}

/** 需求 = 基准 × 季节因子 × 噪声因子（占位参数，待 SME 校准）。 */
export function demandFor(seed: string, tick: number, config: MarketConfig, ticksPerQuarter: number): number {
  const phase = (2 * Math.PI * ((Math.max(1, tick) - 1) % Math.max(1, ticksPerQuarter))) / Math.max(1, ticksPerQuarter);
  const seasonal = 1 + config.seasonality * Math.sin(phase);
  const noise = 1 + config.noise * (2 * hashUnit(seed, tick) - 1);
  return Math.max(0, config.baseDemand * seasonal * noise);
}

/** 单 tick 营收 = 需求 × 份额 × 单价 × 交付效率（万元）。 */
export function revenueFor(
  demand: number,
  state: { business: Record<string, number> },
  price: number
): number {
  const share = state.business.Share ?? 0;
  const deliveryEff = state.business.DeliveryEff ?? 1;
  return demand * share * price * deliveryEff;
}