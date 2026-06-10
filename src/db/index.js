import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, '../../data');
fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(path.join(dataDir, 'reservas.db'));
db.pragma('journal_mode = WAL');

// ---- Migracion idempotente ----
db.exec(`
  CREATE TABLE IF NOT EXISTS business (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'peluqueria',
    timezone TEXT NOT NULL,
    opening_hours TEXT NOT NULL,
    slot_minutes INTEGER NOT NULL DEFAULT 30
  );

  CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    duration_min INTEGER NOT NULL DEFAULT 30,
    price REAL,
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT UNIQUE NOT NULL,
    name TEXT,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS reservations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_name TEXT NOT NULL,
    client_phone TEXT NOT NULL,
    service_id INTEGER,
    service_name TEXT NOT NULL,
    date TEXT NOT NULL,
    time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    notes TEXT,
    source TEXT NOT NULL DEFAULT 'whatsapp',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_res_date ON reservations(date);
  CREATE INDEX IF NOT EXISTS idx_res_status ON reservations(status);
  CREATE INDEX IF NOT EXISTS idx_res_phone ON reservations(client_phone);
`);

// ---- Seed inicial (solo si esta vacio) ----
const businessCount = db.prepare('SELECT COUNT(*) AS n FROM business').get().n;
if (businessCount === 0) {
  // Horario tipico de peluqueria: manana y tarde, sabado solo manana, domingo cerrado.
  const defaultHours = JSON.stringify({
    mon: [['09:00', '14:00'], ['16:00', '20:00']],
    tue: [['09:00', '14:00'], ['16:00', '20:00']],
    wed: [['09:00', '14:00'], ['16:00', '20:00']],
    thu: [['09:00', '14:00'], ['16:00', '20:00']],
    fri: [['09:00', '14:00'], ['16:00', '20:00']],
    sat: [['09:00', '14:00']],
    sun: [],
  });
  db.prepare(
    `INSERT INTO business (name, type, timezone, opening_hours, slot_minutes)
     VALUES (?, 'peluqueria', ?, ?, 30)`
  ).run(config.businessName, config.businessTz, defaultHours);
}

const servicesCount = db.prepare('SELECT COUNT(*) AS n FROM services').get().n;
if (servicesCount === 0) {
  db.prepare(
    `INSERT INTO services (name, duration_min, price, active) VALUES ('Corte de pelo', 30, NULL, 1)`
  ).run();
}

// Sincroniza nombre y zona horaria del negocio desde .env en cada arranque,
// asi editar .env y reiniciar actualiza el panel sin tener que borrar la BD.
db.prepare('UPDATE business SET name = ?, timezone = ?').run(config.businessName, config.businessTz);

export default db;
