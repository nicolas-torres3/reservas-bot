import db from './index.js';

export function getActiveServices() {
  return db.prepare('SELECT * FROM services WHERE active = 1 ORDER BY id').all();
}

// El servicio por defecto (en este MVP, "Corte de pelo").
export function getDefaultService() {
  return db.prepare('SELECT * FROM services WHERE active = 1 ORDER BY id LIMIT 1').get();
}

export function getServiceById(id) {
  return db.prepare('SELECT * FROM services WHERE id = ?').get(id);
}
