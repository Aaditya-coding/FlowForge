export const COMMON_TIMEZONES = [
  "UTC",
  "Asia/Kolkata",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Tokyo",
] as const;

export const SCHEDULE_PRESETS: ReadonlyArray<{ label: string; cron: string }> = [
  { label: "Every minute", cron: "* * * * *" },
  { label: "Every 5 minutes", cron: "*/5 * * * *" },
  { label: "Every hour", cron: "0 * * * *" },
  { label: "Every weekday", cron: "0 9 * * 1-5" },
  { label: "Every Monday at 9 AM", cron: "0 9 * * 1" },
  { label: "Custom cron", cron: "" },
];

const WEEKDAYS: Record<string, string> = {
  "0": "Sunday",
  "1": "Monday",
  "2": "Tuesday",
  "3": "Wednesday",
  "4": "Thursday",
  "5": "Friday",
  "6": "Saturday",
};

/**
 * Validates a standard 5-field cron expression (`minute hour dom month dow`).
 */
export function isValidCronExpression(cron: string): boolean {
  const fields = cron.trim().split(/\s+/);
  if (fields.length !== 5) return false;
  return fields.every((part) => /^(\*|\*\/\d+|\d+(-\d+)?(,\d+(-\d+)?)*)$/.test(part));
}

function matchesCronField(field: string, value: number): boolean {
  if (field === "*") return true;

  for (const part of field.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith("*/")) {
      const step = Number(trimmed.slice(2));
      if (Number.isInteger(step) && step > 0 && value % step === 0) return true;
      continue;
    }

    if (trimmed.includes("-")) {
      const [startStr, endStr] = trimmed.split("-");
      const start = Number(startStr);
      const end = Number(endStr);
      if (Number.isInteger(start) && Number.isInteger(end) && value >= start && value <= end) {
        return true;
      }
      continue;
    }

    const exact = Number(trimmed);
    if (Number.isInteger(exact) && value === exact) return true;
  }

  return false;
}

/**
 * Formats a 5-field cron expression into a human-readable summary for the A3 Schedule UI.
 */
export function describeCronExpression(cron: string): string {
  const trimmed = cron.trim();
  if (!isValidCronExpression(trimmed)) return "Invalid cron expression (use 5 fields: min hr dom mon dow)";
  const [min, hour, dom, month, dow] = trimmed.split(/\s+/);

  if (min === "*" && hour === "*" && dom === "*" && month === "*" && dow === "*") {
    return "Every minute";
  }
  if (min.startsWith("*/") && hour === "*" && dom === "*" && month === "*" && dow === "*") {
    return `Every ${min.slice(2)} minutes`;
  }
  if (/^\d+$/.test(min) && hour === "*" && dom === "*" && month === "*" && dow === "*") {
    return `Every hour at :${min.padStart(2, "0")}`;
  }
  if (/^\d+$/.test(min) && /^\d+$/.test(hour) && dom === "*" && month === "*") {
    const h = Number(hour);
    const period = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 || 12;
    const formatted = `${h12}:${min.padStart(2, "0")} ${period}`;
    if (dow === "*") return `Every day at ${formatted}`;
    if (dow === "1-5") return `Every weekday at ${formatted}`;
    if (WEEKDAYS[dow]) return `Every ${WEEKDAYS[dow]} at ${formatted}`;
  }
  return `Custom schedule (${trimmed})`;
}

/**
 * Computes the next `count` scheduled trigger timestamps formatted in the selected timezone.
 */
export function getNextCronRuns(
  cron: string,
  count = 5,
  timezone = "UTC",
  fromDate: Date = new Date(),
): { iso: string; label: string }[] {
  if (!isValidCronExpression(cron) || count <= 0) return [];
  const [minField, hourField, domField, monthField, dowField] = cron.trim().split(/\s+/);
  const results: { iso: string; label: string }[] = [];

  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone || "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  });

  const partsFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone || "UTC",
    hour12: false,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    weekday: "short",
  });

  const weekdayIndex: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  const cursor = new Date(fromDate.getTime());
  cursor.setSeconds(0, 0);
  cursor.setMinutes(cursor.getMinutes() + 1);

  const maxMinutesToScan = 45 * 24 * 60;
  for (let i = 0; i < maxMinutesToScan && results.length < count; i += 1) {
    const parts = partsFormatter.formatToParts(cursor);
    const getNum = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
    const weekdayStr = parts.find((p) => p.type === "weekday")?.value ?? "Sun";

    const minute = getNum("minute");
    const hour = getNum("hour") % 24;
    const dom = getNum("day");
    const month = getNum("month");
    const dow = weekdayIndex[weekdayStr] ?? cursor.getUTCDay();

    if (
      matchesCronField(minField, minute) &&
      matchesCronField(hourField, hour) &&
      matchesCronField(domField, dom) &&
      matchesCronField(monthField, month) &&
      matchesCronField(dowField, dow)
    ) {
      results.push({
        iso: cursor.toISOString(),
        label: formatter.format(cursor),
      });
    }
    cursor.setMinutes(cursor.getMinutes() + 1);
  }

  return results;
}
