import { expect, it } from "vitest";
import { budgetNotice, chatBudgets, parseBudget } from "../shared/chat-budget";

it("stores budgets per chat and requires a positive cent amount from the editor", () => {
  expect(chatBudgets.schema.parse({})).toEqual({ limits: {} });
  expect(chatBudgets.schema.parse({ limits: { first: 5, second: 2 } }).limits).toEqual({ first: 5, second: 2 });
  expect(parseBudget(" 12.05 ")).toBe(12.05);
  for (const value of ["", "0", "-2", "ten", "1.111", "1e10", "9007199254740992"]) expect(parseBudget(value)).toBeNull();
});

it("flags both budget thresholds and preserves unknown readings", () => {
  expect(budgetNotice(undefined, 100)).toBeNull();
  expect(budgetNotice(10, null)).toBeNull();
  expect(budgetNotice(10, 7.99)).toBeNull();
  expect(budgetNotice(10, 8)).toBe("Approaching budget");
  expect(budgetNotice(10, 9.99)).toBe("Approaching budget");
  expect(budgetNotice(10, 10)).toBe("At or above budget");
});
