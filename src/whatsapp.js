import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode';
import pino from 'pino';
import { emitQr, emitStatus } from './realtime.js';
import { handleIncomingMessage } from './ai/gemini.js';

let sock = null;
const logger = pino({ level: 'warn' });

// Cola por JID: serializa los mensajes de un mismo chat para evitar carreras
// (que dos mensajes seguidos pisen el historial o creen reservas duplicadas).
const queues = new Map();
function enqueue(jid, task) {
  const prev = queues.get(jid) || Promise.resolve();
  const next = prev.then(task).catch((e) => console.error('Error procesando mensaje:', e));
  queues.set(
    jid,
    next.finally(() => {
      if (queues.get(jid) === next) queues.delete(jid);
    })
  );
  return next;
}

export async function connectToWhatsApp() {
  const { state, saveCreds } = await useMultiFileAuthState('auth_info_baileys');
  sock = makeWASocket({ auth: state, logger });

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      try {
        const dataUrl = await qrcode.toDataURL(qr, { margin: 1, width: 320 });
        emitQr(dataUrl);
        console.log('QR de WhatsApp generado. Escanealo desde el panel web.');
      } catch (e) {
        console.error('No se pudo generar el QR:', e);
      }
    }

    if (connection === 'close') {
      emitStatus('disconnected');
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
      console.log('Conexion de WhatsApp cerrada. Reconectar:', shouldReconnect);
      if (shouldReconnect) {
        connectToWhatsApp();
      } else {
        console.log('Sesion cerrada. Elimina la carpeta auth_info_baileys/ y reinicia para vincular otro numero.');
      }
    } else if (connection === 'open') {
      emitStatus('connected');
      console.log('WhatsApp conectado.');
    }
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      if (m.key.fromMe) continue;
      const jid = m.key.remoteJid;
      // Ignora grupos y estados; solo chats individuales.
      if (!jid || jid.endsWith('@g.us') || jid === 'status@broadcast') continue;

      const text =
        m.message?.conversation || m.message?.extendedTextMessage?.text || '';
      if (!text.trim()) continue;

      const phone = jid.split('@')[0];
      enqueue(jid, async () => {
        await sock.sendPresenceUpdate('composing', jid).catch(() => {});
        const reply = await handleIncomingMessage(phone, text.trim());
        await sock.sendMessage(jid, { text: reply });
        await sock.sendPresenceUpdate('paused', jid).catch(() => {});
      });
    }
  });

  return sock;
}

export function getSock() {
  if (!sock) throw new Error('WhatsApp no esta conectado todavia');
  return sock;
}

// Enviar un mensaje de texto a un numero (solo digitos). Usado por el panel (p. ej. al cancelar).
export async function sendText(phone, text) {
  const jid = `${String(phone).replace(/\D/g, '')}@s.whatsapp.net`;
  return getSock().sendMessage(jid, { text });
}
