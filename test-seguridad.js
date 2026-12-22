// Comprueba el acceso al panel sin WhatsApp ni Gemini: node --test test-seguridad.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import express from 'express';
import cookieSignature from 'cookie-signature';

const CLAVE = 'clave-de-prueba-larga';
const SECRETO = 'x'.repeat(40);

function arrancar(env) {
  return spawnSync(process.execPath, ['-e', "import('./src/config.js')"], {
    env: { ...process.env, PANEL_PASSWORD: CLAVE, SESSION_SECRET: SECRETO, ...env },
    encoding: 'utf8',
  });
}

test('no arranca con claves ausentes o publicadas', () => {
  assert.equal(arrancar({}).status, 0);
  for (const env of [
    { PANEL_PASSWORD: '' }, { PANEL_PASSWORD: 'admin' }, { PANEL_PASSWORD: 'cambia-esta-clave' },
    { SESSION_SECRET: '' }, { SESSION_SECRET: 'corto' }, { SESSION_SECRET: 'pon-aqui-una-cadena-larga-y-aleatoria' },
  ]) assert.notEqual(arrancar(env).status, 0, JSON.stringify(env));
});

test('panel: cookie falsa, clave correcta y limite de intentos', async (t) => {
  process.env.PANEL_PASSWORD = CLAVE;
  process.env.SESSION_SECRET = SECRETO;
  const { cookieMiddleware, requireAuth, login, loginLimiter } = await import('./src/auth.js');
  const app = express();
  app.use(express.json(), cookieMiddleware);
  app.post('/api/login', loginLimiter, login);
  app.get('/api/privado', requireAuth, (req, res) => res.json({ ok: true }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const entrar = (password) => fetch(`${base}/api/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
  });

  const falsa = 's:' + cookieSignature.sign('ok', 'dev-insecure-secret-change-me');
  const r = await fetch(`${base}/api/privado`, { headers: { cookie: `rb_session=${encodeURIComponent(falsa)}` } });
  assert.equal(r.status, 401);

  const ok = await entrar(CLAVE);
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(`${base}/api/privado`, { headers: { cookie } })).status, 200);

  assert.equal((await entrar(['x'])).status, 401);
  for (let i = 0; i < 7; i++) assert.equal((await entrar('mala')).status, 401);
  assert.equal((await entrar('mala')).status, 429);
});
