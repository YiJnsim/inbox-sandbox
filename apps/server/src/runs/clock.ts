export interface ClockConfig {
  quarters: number;
  tickUnit: "week" | "month";
  ticksPerQuarter: number;
  tickSeconds: number;
}

export interface ClockSnapshot {
  quarter: number;
  tick: number;
  elapsedMs: number;
  nextTickAtMs: number | null;
  quarterEndsAtMs: number | null;
  finished: boolean;
  totalTicks: number;
  tickMs: number;
}

/** 服务端权威时钟：完全由开局时刻与冻结配置推导，不依赖浏览器或进程内定时器。 */
export function computeClock(startedAt: Date, config: ClockConfig, nowMs: number = Date.now()): ClockSnapshot {
  const tickMs = Math.max(1, config.tickSeconds) * 1000;
  const ticksPerQuarter = Math.max(1, config.ticksPerQuarter);
  const totalTicks = Math.max(1, config.quarters) * ticksPerQuarter;
  const totalMs = totalTicks * tickMs;

  const rawElapsed = Math.max(0, nowMs - startedAt.getTime());
  const elapsedMs = Math.min(rawElapsed, totalMs);
  const tick = Math.min(Math.floor(elapsedMs / tickMs), totalTicks);
  const finished = rawElapsed >= totalMs;

  const quarterIndex = Math.min(Math.floor(tick / ticksPerQuarter), Math.max(0, config.quarters - 1));
  const quarter = quarterIndex + 1;

  const nextTickAtMs = finished ? null : Math.min((tick + 1) * tickMs, totalMs);
  const quarterEndsAtMs = finished ? null : Math.min((quarterIndex + 1) * ticksPerQuarter * tickMs, totalMs);

  return { quarter, tick, elapsedMs, nextTickAtMs, quarterEndsAtMs, finished, totalTicks, tickMs };
}
