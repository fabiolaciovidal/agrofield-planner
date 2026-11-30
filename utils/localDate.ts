// Fechas en la zona horaria del teléfono. `toISOString()` usa UTC y en
// Bolivia (UTC-4) convierte las noches en el día siguiente.

export const toLocalDateInput = (date: Date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const todayLocal = (): string => toLocalDateInput(new Date());

export const addDaysLocal = (days: number, from: Date = new Date()): string => {
  const date = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  date.setDate(date.getDate() + days);
  return toLocalDateInput(date);
};

export const formatDateLong = (isoDate: string): string => {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (!year || !month || !day) return isoDate;
  return new Date(year, month - 1, day).toLocaleDateString('es-BO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
};
