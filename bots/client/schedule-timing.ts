import { validateCronExpression } from "@getpaseo/protocol/schedule/cron-expression";

export const repeatOptions = ["repeatDaily", "repeatWeekdays", "repeatWeekly", "repeatMonthly", "customCron"] as const;
export type Repeat = typeof repeatOptions[number];

export type ScheduleTiming =
  | { repeat: "repeatDaily" | "repeatWeekdays"; time: string }
  | { repeat: "repeatWeekly" | "repeatMonthly"; time: string; days: number[] }
  | { repeat: "customCron"; expression: string };

const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

function validDays(days: number[], monthly: boolean) {
  return days.length > 0 && days.every((day) =>
    Number.isInteger(day) && day >= (monthly ? 1 : 0) && day <= (monthly ? 31 : 6));
}

export function parseTiming(expression: string): ScheduleTiming {
  const custom = { repeat: "customCron" as const, expression };
  const fields = expression.trim().split(/\s+/);
  const [minute, hour, date, month, weekday] = fields;
  if (fields.length !== 5 || month !== "*" || !/^\d{1,2}$/.test(hour) || !/^\d{1,2}$/.test(minute)) return custom;
  const time = hour.padStart(2, "0") + ":" + minute.padStart(2, "0");
  if (!timePattern.test(time)) return custom;
  if (date === "*" && weekday === "*") return { repeat: "repeatDaily", time };
  if (date === "*" && weekday === "1-5") return { repeat: "repeatWeekdays", time };

  const monthly = weekday === "*";
  if (!monthly && date !== "*") return custom;
  const list = monthly ? date : weekday;
  if (!/^\d{1,2}(?:,\d{1,2})*$/.test(list)) return custom;
  const days = [...new Set(list.split(",").map(Number))].sort((a, b) => a - b);
  if (!validDays(days, monthly)) return custom;
  return { repeat: monthly ? "repeatMonthly" : "repeatWeekly", time, days };
}

export function toCron(timing: ScheduleTiming): string | null {
  if (timing.repeat === "customCron") {
    const cron = timing.expression.trim();
    return cron && !validateCronExpression(cron) ? cron : null;
  }
  const time = timePattern.exec(timing.time);
  if (!time) return null;
  const prefix = Number(time[2]) + " " + Number(time[1]);
  if (timing.repeat === "repeatDaily") return prefix + " * * *";
  if (timing.repeat === "repeatWeekdays") return prefix + " * * 1-5";
  if (!("days" in timing)) return null;
  const monthly = timing.repeat === "repeatMonthly";
  if (!validDays(timing.days, monthly)) return null;
  const days = [...new Set(timing.days)].sort((a, b) => a - b).join(",");
  return prefix + (monthly ? " " + days + " * *" : " * * " + days);
}
