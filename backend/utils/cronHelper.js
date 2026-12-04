const DEFAULT_TIMEZONE = 'UTC';

/**
 * Validates a standard 5-field cron expression (`minute hour dom month dow`).
 */
function isValidCronExpression(cron) {
  if (typeof cron !== 'string') return false;
  const fields = cron.trim().split(/\s+/);
  if (fields.length !== 5) return false;
  return fields.every((part) => /^(\*|\*\/\d+|\d+(-\d+)?(,\d+(-\d+)?)*)$/.test(part));
}

/**
 * Checks whether an IANA timezone string is recognized by Intl.DateTimeFormat.
 */
function isValidTimezone(timezone) {
  if (typeof timezone !== 'string' || !timezone.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone.trim() });
    return true;
  } catch {
    return false;
  }
}

function matchesCronField(field, value) {
  if (field === '*') return true;

  for (const part of field.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('*/')) {
      const step = Number(trimmed.slice(2));
      if (Number.isInteger(step) && step > 0 && value % step === 0) return true;
      continue;
    }

    if (trimmed.includes('-')) {
      const [startStr, endStr] = trimmed.split('-');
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

function getDatePartsInTimezone(date, timezone = DEFAULT_TIMEZONE) {
  const tz = isValidTimezone(timezone) ? timezone.trim() : DEFAULT_TIMEZONE;
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour12: false,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    weekday: 'short',
  });

  const parts = formatter.formatToParts(date);
  const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

  const hour = Number(lookup.hour) === 24 ? 0 : Number(lookup.hour);
  return {
    minute: Number(lookup.minute),
    hour,
    day: Number(lookup.day),
    month: Number(lookup.month),
    dow: weekdayMap[lookup.weekday] ?? date.getUTCDay(),
  };
}

/**
 * Computes the next matching Date for a 5-field cron expression in the specified timezone.
 */
function getNextCronRun(cron, timezone = DEFAULT_TIMEZONE, fromDate = new Date()) {
  if (!isValidCronExpression(cron)) return null;
  const [minField, hourField, domField, monthField, dowField] = cron.trim().split(/\s+/);
  const tz = isValidTimezone(timezone) ? timezone.trim() : DEFAULT_TIMEZONE;

  const cursor = new Date(fromDate.getTime());
  cursor.setUTCSeconds(0, 0);
  cursor.setUTCMinutes(cursor.getUTCMinutes() + 1);

  const maxMinutes = 60 * 24 * 60;
  for (let i = 0; i < maxMinutes; i += 1) {
    const parts = getDatePartsInTimezone(cursor, tz);
    if (
      matchesCronField(minField, parts.minute) &&
      matchesCronField(hourField, parts.hour) &&
      matchesCronField(domField, parts.day) &&
      matchesCronField(monthField, parts.month) &&
      matchesCronField(dowField, parts.dow)
    ) {
      return new Date(cursor.getTime());
    }
    cursor.setUTCMinutes(cursor.getUTCMinutes() + 1);
  }

  return null;
}

/**
 * Extracts schedule trigger configuration from a workflow row or payload, if present.
 */
function extractScheduleConfigFromWorkflow(workflow) {
  const nodes = Array.isArray(workflow?.nodes) ? workflow.nodes : [];
  const scheduleNode = nodes.find(
    (node) =>
      node &&
      node.type === 'trigger' &&
      (String(node.label || '').toLowerCase().includes('schedule') ||
        (node.config && typeof node.config.cron === 'string'))
  );

  if (scheduleNode && scheduleNode.config && typeof scheduleNode.config === 'object') {
    const cron = typeof scheduleNode.config.cron === 'string' ? scheduleNode.config.cron.trim() : '';
    const timezone =
      typeof scheduleNode.config.timezone === 'string' && isValidTimezone(scheduleNode.config.timezone)
        ? scheduleNode.config.timezone.trim()
        : DEFAULT_TIMEZONE;
    const enabled = scheduleNode.config.enabled !== false;
    if (cron && isValidCronExpression(cron)) {
      return { cron, timezone, enabled };
    }
  }

  if (typeof workflow?.schedule === 'string' && isValidCronExpression(workflow.schedule)) {
    return {
      cron: workflow.schedule.trim(),
      timezone: DEFAULT_TIMEZONE,
      enabled: true,
    };
  }

  return null;
}

module.exports = {
  DEFAULT_TIMEZONE,
  isValidCronExpression,
  isValidTimezone,
  getNextCronRun,
  extractScheduleConfigFromWorkflow,
};
