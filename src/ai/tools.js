import { Type } from '@google/genai';
import { getFreeSlots, isSlotFree } from '../services/availability.js';
import { createReservation, cancelByPhoneDate } from '../services/reservations.js';
import { getDefaultService } from '../db/services.js';
import { findUpcomingByPhone } from '../db/reservations.js';
import { isValidDate, nowInTz } from '../util/time.js';
import { config } from '../config.js';

// ---- Definicion de las herramientas que Gemini puede invocar (function calling) ----
export const functionDeclarations = [
  {
    name: 'check_availability',
    description:
      'Comprueba si una fecha y hora concretas estan libres. Si no lo estan, devuelve alternativas cercanas.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: { type: Type.STRING, description: 'Fecha YYYY-MM-DD' },
        time: { type: Type.STRING, description: 'Hora en formato HH:mm (24h)' },
      },
      required: ['date', 'time'],
    },
  },
  {
    name: 'create_reservation',
    description:
      'Agenda la cita. Llama a esto SOLO despues de confirmar con el cliente su nombre, la fecha y la hora.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        client_name: { type: Type.STRING, description: 'Nombre del cliente' },
        date: { type: Type.STRING, description: 'Fecha YYYY-MM-DD' },
        time: { type: Type.STRING, description: 'Hora HH:mm (24h)' },
        notes: { type: Type.STRING, description: 'Notas opcionales (p. ej. preferencia de profesional)' },
      },
      required: ['client_name', 'date', 'time'],
    },
  },
  {
    name: 'cancel_reservation',
    description: 'Cancela la cita activa del cliente para una fecha dada.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: { type: Type.STRING, description: 'Fecha YYYY-MM-DD de la cita a cancelar' },
      },
      required: ['date'],
    },
  },
];

// ---- Implementacion: ejecuta una herramienta y devuelve un objeto JSON para Gemini ----
// ctx contiene { phone } del cliente (tomado del JID de WhatsApp, no del modelo).
export async function executeTool(name, args = {}, ctx = {}) {
  const service = getDefaultService();
  const duration = service?.duration_min || 30;

  switch (name) {
    case 'list_available_slots': {
      if (!isValidDate(args.date)) return { error: 'Fecha no valida.' };
      const slots = getFreeSlots(args.date, duration);
      return { date: args.date, available_times: slots, count: slots.length };
    }

    case 'check_availability': {
      const free = isSlotFree(args.date, args.time, duration);
      const alternatives = free ? [] : getFreeSlots(args.date, duration).slice(0, 6);
      return { date: args.date, time: args.time, available: free, alternatives };
    }

    case 'create_reservation': {
      const res = createReservation({
        clientName: args.client_name,
        clientPhone: ctx.phone,
        date: args.date,
        time: args.time,
        notes: args.notes,
      });
      if (!res.ok) {
        const alternatives = getFreeSlots(args.date, duration).slice(0, 6);
        return { success: false, error: res.error, alternatives };
      }
      return {
        success: true,
        reservation: {
          id: res.reservation.id,
          name: res.reservation.client_name,
          date: res.reservation.date,
          time: res.reservation.time,
          service: res.reservation.service_name,
        },
      };
    }

    case 'cancel_reservation': {
      const res = cancelByPhoneDate(ctx.phone, args.date);
      return res.ok ? { success: true } : { success: false, error: res.error };
    }

    case 'get_my_reservations': {
      const { date } = nowInTz(config.businessTz);
      const list = findUpcomingByPhone(ctx.phone, date).map((r) => ({
        date: r.date,
        time: r.time,
        service: r.service_name,
        status: r.status,
      }));
      return { reservations: list, count: list.length };
    }

    default:
      return { error: `Funcion desconocida: ${name}` };
  }
}
