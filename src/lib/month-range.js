export function monthRange(value, fallback) {
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(value || '') ? value : fallback;
  const [year, number] = month.split('-').map(Number);
  const nextYear = number === 12 ? year + 1 : year;
  const nextMonth = number === 12 ? 1 : number + 1;

  return {
    month,
    startDate: `${month}-01`,
    nextMonthStart: `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`
  };
}
