import { Server } from 'socket.io';
import cookieParser from 'cookie-parser';
import { config } from './config.js';

let io = null;
let lastQr = null;
let lastStatus = 'disconnected';

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function initRealtime(httpServer) {
  io = new Server(httpServer);

  // Solo paneles autenticados (misma cookie de sesion firmada que el HTTP) pueden conectarse.
  io.use((socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie || '');
      const unsigned = cookieParser.signedCookie(cookies.rb_session || '', config.sessionSecret);
      if (unsigned === 'ok') return next();
    } catch {
      /* ignore */
    }
    next(new Error('unauthorized'));
  });

  io.on('connection', (socket) => {
    // Al conectar, manda el estado actual de WhatsApp (QR o conectado).
    if (lastQr) socket.emit('wa:qr', lastQr);
    socket.emit('wa:status', lastStatus);
  });

  return io;
}

export function emitQr(dataUrl) {
  lastQr = dataUrl;
  lastStatus = 'qr';
  io?.emit('wa:qr', dataUrl);
  io?.emit('wa:status', 'qr');
}

export function emitStatus(status) {
  lastStatus = status;
  if (status === 'connected') lastQr = null;
  io?.emit('wa:status', status);
}

export function emitReservationNew(reservation) {
  io?.emit('reservation:new', reservation);
}

export function emitReservationUpdate(reservation) {
  io?.emit('reservation:update', reservation);
}
