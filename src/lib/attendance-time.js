export function parseClockMinutes(value) {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(value ?? '').trim());
  if (!match) return Number.NaN;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? '0');
  if (hours > 23 || minutes > 59 || seconds > 59) return Number.NaN;

  // Attendance is measured in whole minutes; schedule seconds do not change that unit.
  return hours * 60 + minutes;
}

export function getJakartaClockMinutes(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === 'hour')?.value);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return Number.NaN;
  return hour * 60 + minute;
}

export function getAttendanceWindow({ currentMinutes, workStart, workEnd, toleranceMinutes = 0 }) {
  const start = parseClockMinutes(workStart);
  const end = parseClockMinutes(workEnd);
  const toleranceText = typeof toleranceMinutes === 'string' ? toleranceMinutes.trim() : null;
  const tolerance = Number(toleranceMinutes);
  const validTolerance =
    (toleranceText === null || /^\d+$/.test(toleranceText)) &&
    Number.isInteger(tolerance) &&
    tolerance >= 0;
  const validConfiguration =
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    end > start &&
    validTolerance &&
    Number.isInteger(currentMinutes) &&
    currentMinutes >= 0 &&
    currentMinutes < 24 * 60;

  if (!validConfiguration) {
    return { allowed: false, phase: 'invalid_configuration', late: false, lateMinutes: 0 };
  }

  const lateThreshold = start + tolerance;

  if (currentMinutes > end) {
    return { allowed: false, phase: 'closed', late: false, lateMinutes: 0 };
  }
  if (currentMinutes <= start) {
    return { allowed: true, phase: 'before_deadline', late: false, lateMinutes: 0 };
  }
  if (currentMinutes <= lateThreshold) {
    return { allowed: true, phase: 'tolerance', late: false, lateMinutes: 0 };
  }
  return {
    allowed: true,
    phase: 'late',
    late: true,
    lateMinutes: currentMinutes - start
  };
}
