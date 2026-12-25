import test from 'node:test';
import assert from 'node:assert/strict';
import { getAttendanceWindow, parseClockMinutes } from '../src/lib/attendance-time.js';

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

test('clock parser handles HH:mm values', () => {
  assert.equal(parseClockMinutes('08:15'), 495);
});
