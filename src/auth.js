import crypto from 'node:crypto';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { config } from './config.js';

// Middleware para parsear cookies firmadas con el secreto de sesion.
export const cookieMiddleware = cookieParser(config.sessionSecret);

export function isAuthed(req) {
  return req.signedCookies?.rb_session === 'ok';
}

// Protege rutas: API -> 401 JSON; paginas -> redirige a /login.
export function requireAuth(req, res, next) {
  if (isAuthed(req)) return next();
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'No autorizado' });
  return res.redirect('/login');
}

// Anti fuerza bruta: 8 intentos fallidos por IP cada 10 minutos.
export const loginLimiter = rateLimit({
  windowMs: 10 * 60_000,
  limit: 8,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Demasiados intentos. Espera 10 minutos.' },
});

// Compara en tiempo constante; el hash iguala los largos.
const digest = (s) => crypto.createHash('sha256').update(s).digest();
function passwordOk(password) {
  return typeof password === 'string' && crypto.timingSafeEqual(digest(password), digest(config.panelPassword));
}

export function login(req, res) {
  const { password } = req.body || {};
  if (passwordOk(password)) {
    res.cookie('rb_session', 'ok', {
      signed: true,
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProd,
      maxAge: 1000 * 60 * 60 * 24 * 30, // 30 dias
    });
    return res.json({ ok: true });
  }
  return res.status(401).json({ ok: false, error: 'Contrasena incorrecta' });
}

export function logout(req, res) {
  res.clearCookie('rb_session');
  res.json({ ok: true });
}
