export function parseClockSeconds(value) {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(value ?? '').trim());
  if (!match) return Number.NaN;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? '0');
  if (hours > 23 || minutes > 59 || seconds > 59) return Number.NaN;
  return hours * 3600 + minutes * 60 + seconds;
}

export function parseClockMinutes(value) {
  const seconds = parseClockSeconds(value);
  return Number.isFinite(seconds) ? Math.floor(seconds / 60) : Number.NaN;
}

export function getJakartaClockSeconds(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === 'hour')?.value);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value);
  const second = Number(parts.find((part) => part.type === 'second')?.value);
  if (![hour, minute, second].every(Number.isInteger)) return Number.NaN;
  return hour * 3600 + minute * 60 + second;
}

export function getJakartaClockMinutes(date = new Date()) {
  const seconds = getJakartaClockSeconds(date);
  return Number.isFinite(seconds) ? Math.floor(seconds / 60) : Number.NaN;
}

export function getCheckoutWindow({ currentSeconds, workEnd }) {
  const endSeconds = parseClockSeconds(workEnd);
  if (!Number.isInteger(endSeconds) || !Number.isInteger(currentSeconds) || currentSeconds < 0 || currentSeconds >= 24 * 3600) {
    return { allowed: false, phase: 'invalid_configuration' };
  }
  return { allowed: currentSeconds >= endSeconds, phase: currentSeconds >= endSeconds ? 'open' : 'before_deadline' };
}

export function formatClockTime(value) {
  const seconds = parseClockSeconds(value);
  if (!Number.isFinite(seconds)) return null;
  const hours = Math.floor(seconds / 3600).toString().padStart(2, '0');
  const minutes = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
  return `${hours}:${minutes}`;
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
