import { parseStateOrThrow, type ValidState } from "./state-schema";

export interface BudgetEffect {
  kind: "transfer" | "spend";
  fromDepartment: string | null;
  toDepartment?: string | null;
  amount: number;
}

export interface Effects {
  stateDeltas?: Record<string, number>;
  trustEffects?: Record<string, number>;
  frictionEffects?: Record<string, number>;
  budgetEffects?: BudgetEffect[];
}

export class BudgetInsufficientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BudgetInsufficientError";
  }
}

export class EffectsInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EffectsInvalidError";
  }
}

const ORG_PATTERN =
  /^(?:(?:trust|morale)\.[A-Za-z][A-Za-z0-9_-]{0,63}|friction\.[A-Za-z][A-Za-z0-9_-]{0,63}\.[A-Za-z][A-Za-z0-9_-]{0,63}|(?:mediaRelation|keyCustomerRelation|supplierRelation|complianceClimate|factionBalance|retention)(?:\.[A-Za-z][A-Za-z0-9_-]{0,63})?|TechDebt)$/;

const BUSINESS_DELTA_KEYS = new Set(["Share", "Price", "Capacity", "Inventory", "ProductStrength", "Sentiment"]);
const NORMALIZED_BUSINESS = new Set(["Share", "ProductStrength", "Sentiment"]);

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function budgetKey(department: string): string {
  return `budget.${department}`;
}

function applyBudgetEffect(state: ValidState, effect: BudgetEffect): void {
  if (!(effect.amount > 0)) throw new EffectsInvalidError("预算操作金额必须大于 0");

  const pool = state.business.BudgetPool ?? 0;

  if (effect.kind === "spend") {
    if (effect.fromDepartment) {
      const key = budgetKey(effect.fromDepartment);
      const balance = state.business[key] ?? 0;
      if (balance < effect.amount) {
        throw new BudgetInsufficientError(`部门 ${effect.fromDepartment} 预算不足`);
      }
      state.business[key] = balance - effect.amount;
    }

    // 公司未用预算不得低于各部门已分配余额之和（契约预算总量约束）
    const departmentTotal = Object.entries(state.business)
      .filter(([key]) => key.startsWith("budget."))
      .reduce((sum, [, value]) => sum + value, 0);

    if (pool < effect.amount) throw new BudgetInsufficientError("公司可用预算不足");
    if (pool - effect.amount < departmentTotal) {
      throw new BudgetInsufficientError("公司未分配预算不足，不能透支部门余额");
    }
    state.business.BudgetPool = pool - effect.amount;
    return;
  }

  const from = effect.fromDepartment;
  const to = effect.toDepartment;
  if (!from || !to || from === to) throw new EffectsInvalidError("转拨必须指定两个不同的部门");

  const fromKey = budgetKey(from);
  const toKey = budgetKey(to);
  const fromBalance = state.business[fromKey] ?? 0;
  if (fromBalance < effect.amount) throw new BudgetInsufficientError(`部门 ${from} 预算不足`);

  state.business[fromKey] = fromBalance - effect.amount;
  state.business[toKey] = (state.business[toKey] ?? 0) + effect.amount;
}

/**
 * 按契约应用选项效果：
 * - 组织差量以内容点计，同键同值只用一次、同键不同值拒绝；
 * - 信任固定 0.10/点，其余组织变量取版本配置，最后统一截断到 [0,1]；
 * - 预算操作在临时副本上逐步验算，任何一步不足整笔抛错（不提交）。
 */
export function applyEffects(state: ValidState, effects: Effects, pointsToState?: Record<string, number>): ValidState {
  const next = JSON.parse(JSON.stringify(state)) as ValidState;

  const orgPoints = new Map<string, number>();
  const businessDeltas: Array<[string, number]> = [];

  function mergeOrg(source: Record<string, number> | undefined): void {
    for (const [key, points] of Object.entries(source ?? {})) {
      if (!ORG_PATTERN.test(key)) throw new EffectsInvalidError(`非法的组织状态键：${key}`);
      const existing = orgPoints.get(key);
      if (existing !== undefined && existing !== points) {
        throw new EffectsInvalidError(`同一状态键声明了冲突的值：${key}`);
      }
      orgPoints.set(key, points);
    }
  }

  mergeOrg(effects.trustEffects);
  mergeOrg(effects.frictionEffects);

  for (const [key, value] of Object.entries(effects.stateDeltas ?? {})) {
    if (ORG_PATTERN.test(key)) {
      mergeOrg({ [key]: value });
    } else if (BUSINESS_DELTA_KEYS.has(key)) {
      businessDeltas.push([key, value]);
    } else {
      throw new EffectsInvalidError(`未知的状态键：${key}`);
    }
  }

  for (const effect of effects.budgetEffects ?? []) {
    applyBudgetEffect(next, effect);
  }

  for (const [key, points] of orgPoints) {
    const factor = key.startsWith("trust.") ? 0.1 : (pointsToState?.[key] ?? pointsToState?.default ?? 0.1);
    const current = next.org[key] ?? 0;
    next.org[key] = clamp01(current + points * factor);
  }

  for (const [key, delta] of businessDeltas) {
    const current = next.business[key] ?? 0;
    const value = current + delta;
    next.business[key] = NORMALIZED_BUSINESS.has(key) ? clamp01(value) : Math.max(0, value);
  }

  return parseStateOrThrow(next);
}