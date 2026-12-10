import type { TimeBand } from "./demo-version";

export function rawKeyScore(scoreKey: Record<string, number>): number {
  return Object.values(scoreKey).reduce((sum, value) => sum + value, 0);
}

/** clip((raw - lo) / (hi - lo), 0, 1)；lo === hi 时取中性 0.5（契约第 2 节）。 */
export function normalizeKeyScore(raw: number, allOptionRawScores: number[]): number {
  const lo = Math.min(...allOptionRawScores);
  const hi = Math.max(...allOptionRawScores);
  if (lo === hi) return 0.5;
  const value = (raw - lo) / (hi - lo);
  return Math.min(1, Math.max(0, value));
}

/** 选择首个 latencyMs <= throughMs 的档；throughMs=null 为无上界（契约第 4 节）。 */
export function timeScoreFor(latencyMs: number, bands: TimeBand[]): number {
  for (const band of bands) {
    if (band.throughMs === null || latencyMs <= band.throughMs) return band.score;
  }
  return bands[bands.length - 1]?.score ?? 0;
}
