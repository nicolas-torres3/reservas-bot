import {
  insertReservation,
  updateReservationStatus,
  findActiveReservation,
} from '../db/reservations.js';
import { upsertClient } from '../db/clients.js';
import { getDefaultService, getServiceById } from '../db/services.js';
import { isSlotFree } from './availability.js';
import { addMinutes, isValidDate, isValidTime, nowInTz } from '../util/time.js';
import { emitReservationNew, emitReservationUpdate } from '../realtime.js';
import { config } from '../config.js';

const STATUSES = ['pending', 'confirmed', 'cancelled', 'done'];

// Crea una reserva validando disponibilidad y emite el evento en vivo al panel.
export function createReservation({ clientName, clientPhone, date, time, serviceId, notes }) {
  const service = serviceId ? getServiceById(serviceId) : getDefaultService();
  if (!service) return { ok: false, error: 'No hay servicios configurados.' };
  if (!clientName || !clientName.trim()) return { ok: false, error: 'Falta el nombre del cliente.' };
  if (!isValidDate(date)) return { ok: false, error: 'Fecha no valida (usa YYYY-MM-DD).' };
  if (!isValidTime(time)) return { ok: false, error: 'Hora no valida (usa HH:mm).' };
  const now = nowInTz(config.businessTz);
  if (date < now.date || (date === now.date && time <= now.time)) {
    return { ok: false, error: 'Esa fecha y hora ya han pasado.' };
  }
  if (!isSlotFree(date, time, service.duration_min)) {
    return { ok: false, error: 'Ese hueco no esta disponible.' };
  }

  upsertClient(clientPhone, clientName.trim());
  const reservation = insertReservation({
    client_name: clientName.trim(),
    client_phone: clientPhone,
    service_id: service.id,
    service_name: service.name,
    date,
    time,
    end_time: addMinutes(time, service.duration_min),
    status: 'pending',
    notes: notes || null,
    source: 'whatsapp',
  });

  emitReservationNew(reservation);
  return { ok: true, reservation };
}

// Cambia el estado (confirmar/cancelar/marcar hecha) y reemite al panel.
export function setStatus(id, status) {
  if (!STATUSES.includes(status)) return { ok: false, error: 'Estado no valido.' };
  const reservation = updateReservationStatus(id, status);
  if (!reservation) return { ok: false, error: 'Reserva no encontrada.' };
  emitReservationUpdate(reservation);
  return { ok: true, reservation };
}

export function cancelByPhoneDate(phone, date) {
  const r = findActiveReservation(phone, date);
  if (!r) return { ok: false, error: 'No encontre una reserva activa para esa fecha.' };
  return setStatus(r.id, 'cancelled');
}
