import db from './index.js';

// Crea o actualiza el cliente identificado por su telefono.
export function upsertClient(phone, name) {
  const existing = db.prepare('SELECT * FROM clients WHERE phone = ?').get(phone);
  if (existing) {
    if (name && name !== existing.name) {
      db.prepare('UPDATE clients SET name = ? WHERE phone = ?').run(name, phone);
    }
    return { ...existing, name: name || existing.name };
  }
  const info = db
    .prepare('INSERT INTO clients (phone, name) VALUES (?, ?)')
    .run(phone, name || null);
  return { id: info.lastInsertRowid, phone, name: name || null };
}

export function getClientByPhone(phone) {
  return db.prepare('SELECT * FROM clients WHERE phone = ?').get(phone);
}
