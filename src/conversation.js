// Estado de conversacion por telefono: guarda el historial de chat con Gemini
// para dar contexto multivuelta. En memoria (se pierde al reiniciar; suficiente para el MVP).

const sessions = new Map(); // phone -> { history: Content[], updatedAt: number }
const MAX_AGE_MS = 1000 * 60 * 60 * 2; // 2 horas de inactividad
const MAX_ITEMS = 40; // poda de turnos antiguos

export function getHistory(phone) {
  const s = sessions.get(phone);
  if (!s) return [];
  if (Date.now() - s.updatedAt > MAX_AGE_MS) {
    sessions.delete(phone);
    return [];
  }
  return s.history;
}

export function setHistory(phone, history) {
  let h = Array.isArray(history) ? history : [];
  if (h.length > MAX_ITEMS) {
    h = h.slice(h.length - MAX_ITEMS);
    // El historial debe empezar por un turno de usuario para que la API lo acepte.
    while (h.length && h[0].role !== 'user') h.shift();
  }
  sessions.set(phone, { history: h, updatedAt: Date.now() });
}

export function clearHistory(phone) {
  sessions.delete(phone);
}
