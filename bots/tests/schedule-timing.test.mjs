import { strict as assert } from "node:assert";
import { test } from "node:test";
import { parseTiming, toCron } from "../client/schedule-timing.ts";

for (const [label, timing, cron] of [
  ["daily", { repeat: "repeatDaily", time: "09:05" }, "5 9 * * *"],
  ["weekdays", { repeat: "repeatWeekdays", time: "09:05" }, "5 9 * * 1-5"],
  ["weekly", { repeat: "repeatWeekly", time: "09:05", days: [0, 1, 5] }, "5 9 * * 0,1,5"],
  ["monthly", { repeat: "repeatMonthly", time: "09:05", days: [1, 15, 31] }, "5 9 1,15,31 * *"],
  ["advanced", { repeat: "customCron", expression: "*/20 8-17 * 1-6 1-5" }, "*/20 8-17 * 1-6 1-5"],
]) {
  test(label + " schedule round trips through Cron", () => {
    assert.equal(toCron(timing), cron);
    assert.deepEqual(parseTiming(cron), timing);
  });
}

test("opens existing single-day and compatible multi-day Cron rules as presets", () => {
  assert.deepEqual(parseTiming("0 9 * * 1"), { repeat: "repeatWeekly", time: "09:00", days: [1] });
  assert.deepEqual(parseTiming("30 7 * * 1,2,3,4,5"), { repeat: "repeatWeekly", time: "07:30", days: [1, 2, 3, 4, 5] });
  assert.equal(toCron({ repeat: "repeatMonthly", time: "00:05", days: [31, 2, 2] }), "5 0 2,31 * *");
});

test("requires a valid time, selected days, and a five-field custom Cron", () => {
  assert.equal(toCron({ repeat: "repeatDaily", time: "24:00" }), null);
  assert.equal(toCron({ repeat: "repeatWeekly", time: "09:00", days: [] }), null);
  assert.equal(toCron({ repeat: "repeatMonthly", time: "09:00", days: [0] }), null);
  assert.equal(toCron({ repeat: "customCron", expression: "0 9 * *" }), null);
  assert.equal(toCron({ repeat: "customCron", expression: "99 99 * * *" }), null);
});
