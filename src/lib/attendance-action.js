let attendanceAction = null;

export function registerAttendanceAction(action) {
  attendanceAction = action;
  return () => {
    if (attendanceAction === action) attendanceAction = null;
  };
}

export function triggerAttendanceAction() {
  attendanceAction?.();
}
