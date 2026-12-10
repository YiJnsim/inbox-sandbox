import { z } from "zod";

/** 契约 state.schema.json 的 OrgKey 正则。 */
const ORG_KEY_PATTERN =
  /^(?:(?:trust|morale)\.[A-Za-z][A-Za-z0-9_-]{0,63}|friction\.[A-Za-z][A-Za-z0-9_-]{0,63}\.[A-Za-z][A-Za-z0-9_-]{0,63}|(?:mediaRelation|keyCustomerRelation|supplierRelation|complianceClimate|factionBalance|retention)(?:\.[A-Za-z][A-Za-z0-9_-]{0,63})?|TechDebt)$/;

const NORMALIZED_KEYS = new Set(["Share", "DeliveryRate", "DeliveryEff", "ProductStrength", "Sentiment"]);
const MONEY_KEYS = new Set(["BudgetPool", "Revenue", "Cost", "Price"]);
const PLAIN_KEYS = new Set(["Capacity", "Inventory"]);

const budgetKeyPattern = /^budget\.[A-Za-z][A-Za-z0-9_-]{0,63}$/;

export const stateSchema = z
  .object({
    business: z.record(z.string(), z.number()).superRefine((value, ctx) => {
      if (!("BudgetPool" in value)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "business 必须包含 BudgetPool" });
      }

      for (const [key, amount] of Object.entries(value)) {
        if (NORMALIZED_KEYS.has(key)) {
          if (amount < 0 || amount > 1) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: `business.${key} 必须在 [0,1]` });
          }
        } else if (MONEY_KEYS.has(key) || PLAIN_KEYS.has(key) || budgetKeyPattern.test(key)) {
          if (amount < 0) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: `business.${key} 不能为负` });
          }
        } else {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: `未知的业务状态键：${key}` });
        }
      }
    }),
    org: z.record(z.string().regex(ORG_KEY_PATTERN, "组织状态键不符合契约"), z.number().min(0).max(1))
  })
  .strict();

export type ValidState = z.infer<typeof stateSchema>;

export class StateInvalidError extends Error {
  constructor(public readonly detail: string) {
    super("对局状态不符合契约");
    this.name = "StateInvalidError";
  }
}

/** 读取/返回前统一校验；脏数据不进入响应。 */
export function parseStateOrThrow(raw: unknown): ValidState {
  const parsed = stateSchema.safeParse(raw);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
    throw new StateInvalidError(detail);
  }
  return parsed.data;
}
