// Utilidades de fecha/hora conscientes de la zona horaria del negocio.

// Fecha y hora actuales (en la tz dada) como { date: 'YYYY-MM-DD', time: 'HH:mm' }.
export function nowInTz(tz) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t)?.value;
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  let hour = get('hour');
  if (hour === '24') hour = '00'; // algunos entornos devuelven 24 a medianoche
  const time = `${hour}:${get('minute')}`;
  return { date, time };
}

// Clave de dia de la semana ('mon','tue',...,'sun') para una fecha YYYY-MM-DD en la tz dada.
export function weekdayKey(dateStr, tz) {
  // Mediodia UTC para evitar saltos de dia por desfase horario.
  const d = new Date(`${dateStr}T12:00:00Z`);
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' })
    .format(d)
    .toLowerCase();
  return wd.slice(0, 3);
}

export function timeToMinutes(t) {
  const [h, m] = String(t).split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function addMinutes(t, mins) {
  return minutesToTime(timeToMinutes(t) + mins);
}

export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Valida formato YYYY-MM-DD y que sea una fecha real.
export function isValidDate(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

// Valida formato HH:mm (24h).
export function isValidTime(s) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s));
}
