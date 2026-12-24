export function parseClockMinutes(value) {
  const [hours, minutes] = String(value || '00:00').split(':').map(Number);
  return hours * 60 + minutes;
}

export function getAttendanceWindow({ currentMinutes, workStart, workEnd, toleranceMinutes = 0 }) {
  const start = parseClockMinutes(workStart);
  const end = parseClockMinutes(workEnd);
  const tolerance = Math.max(0, Number(toleranceMinutes) || 0);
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
