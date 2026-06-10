import db from './index.js';

// Reservas activas (pendientes/confirmadas) de un dia, para calcular disponibilidad.
export function getActiveReservationsByDate(date) {
  return db
    .prepare(
      `SELECT * FROM reservations
       WHERE date = ? AND status IN ('pending','confirmed')
       ORDER BY time`
    )
    .all(date);
}

export function insertReservation(r) {
  const info = db
    .prepare(
      `INSERT INTO reservations
         (client_name, client_phone, service_id, service_name, date, time, end_time, status, notes, source)
       VALUES
         (@client_name, @client_phone, @service_id, @service_name, @date, @time, @end_time, @status, @notes, @source)`
    )
    .run({
      service_id: null,
      status: 'pending',
      notes: null,
      source: 'whatsapp',
      ...r,
    });
  return getReservationById(info.lastInsertRowid);
}

export function getReservationById(id) {
  return db.prepare('SELECT * FROM reservations WHERE id = ?').get(id);
}

export function updateReservationStatus(id, status) {
  db.prepare('UPDATE reservations SET status = ? WHERE id = ?').run(status, id);
  return getReservationById(id);
}

export function listReservations() {
  return db.prepare('SELECT * FROM reservations ORDER BY date DESC, time DESC').all();
}

export function listReservationsBetween(startDate, endDate) {
  return db
    .prepare('SELECT * FROM reservations WHERE date >= ? AND date <= ? ORDER BY date, time')
    .all(startDate, endDate);
}

// Primera reserva activa de un cliente para una fecha (para cancelar desde el chat).
export function findActiveReservation(phone, date) {
  return db
    .prepare(
      `SELECT * FROM reservations
       WHERE client_phone = ? AND date = ? AND status IN ('pending','confirmed')
       ORDER BY time LIMIT 1`
    )
    .get(phone, date);
}

// Proximas reservas activas de un cliente desde una fecha.
export function findUpcomingByPhone(phone, fromDate) {
  return db
    .prepare(
      `SELECT * FROM reservations
       WHERE client_phone = ? AND date >= ? AND status IN ('pending','confirmed')
       ORDER BY date, time`
    )
    .all(phone, fromDate);
}
