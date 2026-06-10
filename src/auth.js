import cookieParser from 'cookie-parser';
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

export function login(req, res) {
  const { password } = req.body || {};
  if (password && password === config.panelPassword) {
    res.cookie('rb_session', 'ok', {
      signed: true,
      httpOnly: true,
      sameSite: 'lax',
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
