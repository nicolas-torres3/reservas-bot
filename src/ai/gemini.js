import { GoogleGenAI } from '@google/genai';
import { config, hasGemini } from '../config.js';
import { functionDeclarations, executeTool } from './tools.js';
import { getActiveServices, getDefaultService } from '../db/services.js';
import { getBusiness, getFreeSlots } from '../services/availability.js';
import { nowInTz, weekdayKey, addDays } from '../util/time.js';
import { getHistory, setHistory } from '../conversation.js';

const ai = hasGemini ? new GoogleGenAI({ apiKey: config.geminiApiKey }) : null;

const DAY_NAMES = {
  mon: 'lunes', tue: 'martes', wed: 'miercoles', thu: 'jueves',
  fri: 'viernes', sat: 'sabado', sun: 'domingo',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Extrae el retraso sugerido por la API (campo retryDelay o texto "retry in Ns").
function parseRetryMs(err) {
  const msg = String(err?.message || '');
  const m = msg.match(/retryDelay"?\s*:?\s*"?(\d+(?:\.\d+)?)s/i) || msg.match(/retry in (\d+(?:\.\d+)?)s/i);
  return m ? Math.ceil(parseFloat(m[1]) * 1000) : null;
}
function isDailyQuota(err) {
  return /PerDay/i.test(String(err?.message || ''));
}

// Envia un mensaje reintentando ante limites transitorios (429 por minuto / 503).
// No reintenta el limite DIARIO (no se recupera en segundos).
async function sendWithRetry(chat, message) {
  let attempt = 0;
  for (;;) {
    try {
      return await chat.sendMessage({ message });
    } catch (err) {
      const status = err?.status;
      const retryable = (status === 429 || status === 503) && !isDailyQuota(err);
      if (!retryable || attempt >= 2) throw err;
      const wait = Math.min(parseRetryMs(err) ?? 1500 * (attempt + 1), 18000);
      attempt += 1;
      console.warn(`[gemini] ${status}; reintentando (${attempt}) en ${Math.round(wait / 1000)}s`);
      await sleep(wait);
    }
  }
}

// Resumen compacto de huecos reales para inyectar en el prompt: asi el modelo
// responde preguntas de disponibilidad SIN gastar llamadas a herramientas.
function buildAvailabilitySnapshot(business) {
  const service = getDefaultService();
  const dur = service?.duration_min || 30;
  const { date: today } = nowInTz(business.timezone);
  const out = [];
  let d = today;
  for (let i = 0; i < 21 && out.length < 8; i++) {
    const slots = getFreeSlots(d, dur);
    if (slots.length) {
      out.push(`- ${d} (${DAY_NAMES[weekdayKey(d, business.timezone)]}): ${slots.join(', ')}`);
    }
    d = addDays(d, 1);
  }
  return out.length ? out.join('\n') : '(no hay huecos libres en los proximos dias)';
}

function buildSystemInstruction() {
  const business = getBusiness();
  const services = getActiveServices();
  const { date, time } = nowInTz(business.timezone);
  const hours = JSON.parse(business.opening_hours);

  const horarioTxt = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
    .map((k) => {
      const ranges = hours[k] || [];
      const r = ranges.length ? ranges.map(([a, b]) => `${a}-${b}`).join(' y ') : 'cerrado';
      return `${DAY_NAMES[k]}: ${r}`;
    })
    .join('\n');

  const serviceTxt = services
    .map((s) => `- ${s.name} (${s.duration_min} min${s.price ? `, ${s.price} EUR` : ''})`)
    .join('\n');
  const single = services.length === 1 ? services[0] : null;

  return `Eres el asistente de reservas de "${business.name}". Tu unico trabajo es agendar, consultar y cancelar citas por WhatsApp de forma rapida, amable y sin rodeos.

Fecha y hora actuales (zona ${business.timezone}): ${date} ${time}.

Horario de atencion:
${horarioTxt}

Servicios:
${serviceTxt}

${single
  ? `Solo hay un servicio ("${single.name}", ${single.duration_min} min). NO preguntes que servicio quiere: da por hecho que es "${single.name}".`
  : 'Si no queda claro, pregunta que servicio desea.'}

DISPONIBILIDAD (huecos REALES libres en los proximos dias):
${buildAvailabilitySnapshot(business)}

Reglas:
- Se breve y natural, como una recepcionista por WhatsApp. Tutea al cliente.
- Usa la lista de DISPONIBILIDAD de arriba para proponer y validar horas SIN llamar a ninguna herramienta. No inventes huecos que no esten en la lista.
- Para agendar necesitas: nombre del cliente, fecha y hora. NO pidas el telefono (ya lo tienes).
- Interpreta fechas relativas ("manana", "el viernes", "pasado manana") y conviertelas a YYYY-MM-DD usando la fecha actual de arriba. La hora siempre en HH:mm de 24h.
- Si la hora pedida no esta en la lista, ofrece 2 o 3 alternativas reales de la lista (del mismo dia o del dia mas cercano con huecos).
- Confirma SIEMPRE los datos (nombre, dia y hora) en un mensaje antes de agendar. En cuanto el cliente confirme, llama a create_reservation.
- Tras agendar, confirma al cliente con el dia y la hora concretos.
- Solo usa la herramienta check_availability si te preguntan por una fecha que NO aparece en la lista de DISPONIBILIDAD.
- No agendes fechas/horas pasadas ni fuera de horario.
- Si te piden algo que no sea reservar/consultar/cancelar citas, responde con amabilidad que solo gestionas las reservas.
- No inventes precios ni servicios. Evita los emojis (como mucho uno ocasional).`;
}

// Procesa un mensaje entrante y devuelve la respuesta de texto para el cliente.
export async function handleIncomingMessage(phone, text) {
  if (!ai) {
    return 'El asistente todavia no esta configurado (falta la clave de Gemini). Avisa al negocio, por favor.';
  }

  try {
    const history = getHistory(phone);
    const chat = ai.chats.create({
      model: config.geminiModel,
      history,
      config: {
        systemInstruction: buildSystemInstruction(),
        tools: [{ functionDeclarations }],
        temperature: 0.4,
      },
    });

    let response = await sendWithRetry(chat, text);

    // Bucle de tool-calling: ejecuta funciones hasta que el modelo responda con texto.
    let guard = 0;
    while (response.functionCalls && response.functionCalls.length > 0 && guard < 6) {
      guard += 1;
      const parts = [];
      for (const call of response.functionCalls) {
        const result = await executeTool(call.name, call.args || {}, { phone });
        parts.push({ functionResponse: { name: call.name, response: result } });
      }
      response = await sendWithRetry(chat, parts);
    }

    setHistory(phone, chat.getHistory());
    return response.text || 'Perdona, no te he entendido. Puedes repetirlo, por favor?';
  } catch (err) {
    if (err?.status === 429) {
      console.error(
        `[gemini] Cuota agotada (429) ${isDailyQuota(err) ? '- limite DIARIO del plan gratuito' : '- limite por minuto'}.`
      );
      return isDailyQuota(err)
        ? 'Disculpa, el asistente automatico ha alcanzado su limite por hoy. El equipo te respondera en cuanto pueda, o puedes escribir de nuevo mas tarde. Gracias por tu paciencia.'
        : 'Ahora mismo tengo muchas solicitudes a la vez. Escribeme de nuevo en un minuto y te atiendo, gracias.';
    }
    console.error('Error en Gemini:', err);
    return 'Uy, ha habido un problema al procesar tu mensaje. Intentalo de nuevo en un momento, por favor.';
  }
}
