import test from 'node:test';
import assert from 'node:assert/strict';
import { formatClockTime, getAttendanceWindow, getCheckoutWindow, getJakartaClockMinutes, getJakartaClockSeconds, parseClockMinutes } from '../src/lib/attendance-time.js';

test('Jam Masuk is a lateness deadline, not the opening time', () => {
  assert.deepEqual(getAttendanceWindow({ currentMinutes: 7 * 60, workStart: '08:00', workEnd: '16:00', toleranceMinutes: 15 }), {
    allowed: true, phase: 'before_deadline', late: false, lateMinutes: 0
  });
});

test('tolerance extends the on-time cutoff from Jam Masuk', () => {
  assert.equal(getAttendanceWindow({ currentMinutes: 8 * 60 + 15, workStart: '08:00', workEnd: '16:00', toleranceMinutes: 15 }).phase, 'tolerance');
  assert.deepEqual(getAttendanceWindow({ currentMinutes: 8 * 60 + 16, workStart: '08:00', workEnd: '16:00', toleranceMinutes: 15 }), {
    allowed: true, phase: 'late', late: true, lateMinutes: 16
  });
});

test('late check-in stays allowed and records minutes until Jam Pulang', () => {
  assert.deepEqual(getAttendanceWindow({ currentMinutes: 9 * 60 + 5, workStart: '08:00', workEnd: '16:00', toleranceMinutes: 15 }), {
    allowed: true, phase: 'late', late: true, lateMinutes: 65
  });
});

test('check-in closes after Jam Pulang', () => {
  assert.equal(getAttendanceWindow({ currentMinutes: 16 * 60 + 1, workStart: '08:00', workEnd: '16:00', toleranceMinutes: 0 }).phase, 'closed');
});

test('clock parser handles HH:mm and PostgreSQL HH:mm:ss values', () => {
  assert.equal(parseClockMinutes('08:15'), 495);
  assert.equal(parseClockMinutes('08:00:00'), 480);
  assert.equal(parseClockMinutes('16:00:00'), 960);
  assert.equal(Number.isNaN(parseClockMinutes('08:60:00')), true);
});

test('production WIB timestamp with HH:mm:ss schedule yields finite late minutes from shift start', () => {
  const currentMinutes = getJakartaClockMinutes(new Date('2026-12-25T03:02:24.000Z'));
  const result = getAttendanceWindow({
    currentMinutes,
    workStart: '08:00:00',
    workEnd: '16:00:00',
    toleranceMinutes: 100
  });

  assert.equal(currentMinutes, 10 * 60 + 2);
  assert.equal(result.allowed, true);
  assert.equal(result.late, true);
  assert.equal(result.phase, 'late');
  assert.equal(result.lateMinutes, 122);
  assert.equal(Number.isFinite(result.lateMinutes), true);
  assert.equal(Number.isInteger(result.lateMinutes), true);
});

test('on-time and check-out calculations accept HH:mm:ss schedule values', () => {
  const onTime = getAttendanceWindow({
    currentMinutes: getJakartaClockMinutes(new Date('2026-12-25T00:55:00.000Z')),
    workStart: '08:00:00',
    workEnd: '16:00:00',
    toleranceMinutes: 100
  });
  const checkOutAt = getJakartaClockMinutes(new Date('2026-12-25T08:00:00.000Z'));
  const endMinutes = parseClockMinutes('16:00:00');
  const earlyLeaveMinutes = Math.max(0, endMinutes - checkOutAt);

  assert.equal(onTime.late, false);
  assert.equal(onTime.lateMinutes, 0);
  assert.equal(checkOutAt, 15 * 60);
  assert.equal(earlyLeaveMinutes, 60);
  assert.equal(Number.isFinite(earlyLeaveMinutes), true);
  assert.equal(Number.isInteger(earlyLeaveMinutes), true);
});

test('checkout unlocks at configured WIB time with second-level precision', () => {
  const checkout = (iso, workEnd = '16:00:00') => getCheckoutWindow({
    currentSeconds: getJakartaClockSeconds(new Date(iso)),
    workEnd
  });

  assert.deepEqual(checkout('2026-12-25T08:59:59.000Z'), { allowed: false, phase: 'before_deadline' });
  assert.deepEqual(checkout('2026-12-25T09:00:00.000Z'), { allowed: true, phase: 'open' });
  assert.deepEqual(checkout('2026-12-25T11:15:00.000Z'), { allowed: true, phase: 'open' });
  assert.deepEqual(checkout('2026-12-25T09:00:00.000Z', '16:00'), { allowed: true, phase: 'open' });
  assert.equal(formatClockTime('16:00:00'), '16:00');
  assert.equal(formatClockTime('16:00'), '16:00');
  assert.equal(getCheckoutWindow({ currentSeconds: 57600, workEnd: 'invalid' }).phase, 'invalid_configuration');
});

test('invalid schedule and tolerance are reported instead of producing NaN minutes', () => {
  assert.equal(getAttendanceWindow({ currentMinutes: 602, workStart: '08:00:00', workEnd: '16:00:00', toleranceMinutes: 'NaN' }).phase, 'invalid_configuration');
  assert.equal(getAttendanceWindow({ currentMinutes: 602, workStart: '08:xx:00', workEnd: '16:00:00', toleranceMinutes: 0 }).phase, 'invalid_configuration');
});
