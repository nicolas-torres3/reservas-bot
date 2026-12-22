import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { config, hasGemini } from './src/config.js';
import './src/db/index.js'; // inicializa la BD (migracion + seed) al importar
import { initRealtime } from './src/realtime.js';
import { cookieMiddleware, requireAuth, isAuthed, login, loginLimiter, logout } from './src/auth.js';
import { connectToWhatsApp, sendText } from './src/whatsapp.js';
import { getActiveServices } from './src/db/services.js';
import { getBusiness } from './src/services/availability.js';
import { listReservations, listReservationsBetween } from './src/db/reservations.js';
import { setStatus } from './src/services/reservations.js';
import { nowInTz, addDays } from './src/util/time.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, 'public');

const app = express();
// Numero de proxies delante (Caddy, nginx). 0 = expuesto directo; no confiar en X-Forwarded-For.
app.set('trust proxy', Number(process.env.TRUST_PROXY) || 0);
const server = http.createServer(app);

app.use(express.json());
app.use(cookieMiddleware);

// ---- Rutas publicas (login) ----
app.post('/api/login', loginLimiter, login);
app.post('/api/logout', logout);
app.get('/login', (req, res) => {
  if (isAuthed(req)) return res.redirect('/');
  res.sendFile(path.join(publicDir, 'login.html'));
});

// Estaticos no sensibles (css, js)
app.use('/css', express.static(path.join(publicDir, 'css')));
app.use('/js', express.static(path.join(publicDir, 'js')));

// ---- A partir de aqui, todo requiere sesion ----
app.get('/', requireAuth, (req, res) => res.sendFile(path.join(publicDir, 'index.html')));

app.get('/api/business', requireAuth, (req, res) => {
  const b = getBusiness();
  res.json({
    name: b.name,
    type: b.type,
    timezone: b.timezone,
    slot_minutes: b.slot_minutes,
    opening_hours: JSON.parse(b.opening_hours),
  });
});

app.get('/api/services', requireAuth, (req, res) => res.json(getActiveServices()));

app.get('/api/reservations', requireAuth, (req, res) => {
  const filter = req.query.filter || 'today';
  const { date: today } = nowInTz(getBusiness().timezone);
  if (filter === 'all') return res.json(listReservations());
  if (filter === 'week') return res.json(listReservationsBetween(today, addDays(today, 7)));
  return res.json(listReservationsBetween(today, today)); // today
});

app.patch('/api/reservations/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};
  const result = setStatus(id, status);
  if (!result.ok) return res.status(400).json(result);

  // Aviso opcional al cliente por WhatsApp si se cancela.
  if (status === 'cancelled') {
    const r = result.reservation;
    sendText(
      r.client_phone,
      `Hola ${r.client_name}, tu cita del ${r.date} a las ${r.time} ha sido cancelada. Si quieres, escribenos para reprogramarla.`
    ).catch(() => {});
  }
  res.json(result);
});

// ---- Arranque ----
initRealtime(server);
server.listen(config.port, () => {
  console.log(`\n  Panel disponible en http://localhost:${config.port}`);
  console.log(`  Negocio: ${getBusiness().name}  (zona ${config.businessTz})`);
  if (!hasGemini) {
    console.log('  AVISO: falta GEMINI_API_KEY en .env -> el bot respondera un aviso hasta que la configures.\n');
  } else {
    console.log('');
  }
});

connectToWhatsApp().catch((e) => console.error('Error iniciando WhatsApp:', e));
