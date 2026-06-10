import db from '../db/index.js';
import { getActiveReservationsByDate } from '../db/reservations.js';
import { weekdayKey, timeToMinutes, minutesToTime, isValidDate } from '../util/time.js';

export function getBusiness() {
  return db.prepare('SELECT * FROM business ORDER BY id LIMIT 1').get();
}

// Tramos de apertura [startMin, endMin] para una fecha concreta.
function openingRangesFor(dateStr, business) {
  const hours = JSON.parse(business.opening_hours);
  const key = weekdayKey(dateStr, business.timezone);
  const ranges = hours[key] || [];
  return ranges.map(([a, b]) => [timeToMinutes(a), timeToMinutes(b)]);
}

// Horas de inicio candidatas (cada slot_minutes) donde cabe la duracion completa.
export function getCandidateSlots(dateStr, durationMin) {
  const business = getBusiness();
  const step = business.slot_minutes || 30;
  const ranges = openingRangesFor(dateStr, business);
  const slots = [];
  for (const [start, end] of ranges) {
    for (let t = start; t + durationMin <= end; t += step) {
      slots.push(minutesToTime(t));
    }
  }
  return slots;
}

// True si [time, time+dur) no solapa con ninguna reserva activa del dia.
function overlapsExisting(timeStr, durationMin, reservations) {
  const s = timeToMinutes(timeStr);
  const e = s + durationMin;
  return reservations.some((r) => {
    const rs = timeToMinutes(r.time);
    const re = timeToMinutes(r.end_time);
    return s < re && rs < e;
  });
}

export function getFreeSlots(dateStr, durationMin) {
  if (!isValidDate(dateStr)) return [];
  const candidates = getCandidateSlots(dateStr, durationMin);
  const reservations = getActiveReservationsByDate(dateStr);
  return candidates.filter((t) => !overlapsExisting(t, durationMin, reservations));
}

export function isSlotFree(dateStr, timeStr, durationMin) {
  if (!isValidDate(dateStr)) return false;
  const candidates = getCandidateSlots(dateStr, durationMin);
  if (!candidates.includes(timeStr)) return false; // fuera de horario o no alineado al slot
  const reservations = getActiveReservationsByDate(dateStr);
  return !overlapsExisting(timeStr, durationMin, reservations);
}
