// ============================================================================
//  Prueba de agendado SIN Gemini.
//  Simula lo que hace el bot cuando decide reservar: llama a la misma funcion
//  (executeTool 'create_reservation') que invocaria la IA, y luego comprueba
//  que la cita quedo guardada en la base de datos y se ve en el panel.
//
//  Uso (desde la carpeta reservas-bot):
//     runtime\node-v24.16.0-win-x64\node.exe test-agenda.js
//  o, si tienes Node en el PATH:
//     node test-agenda.js
// ============================================================================

import './src/db/index.js'; // inicializa la BD (migracion + seed)
import { executeTool } from './src/ai/tools.js';
import { getBusiness, getFreeSlots } from './src/services/availability.js';
import { getDefaultService } from './src/db/services.js';
import { findUpcomingByPhone } from './src/db/reservations.js';
import { nowInTz, addDays } from './src/util/time.js';

const TEST_PHONE = '34600000000'; // telefono ficticio de cliente de prueba
const TEST_NAME = 'Cliente de Prueba';

function pickFreeSlot() {
  const business = getBusiness();
  const dur = getDefaultService()?.duration_min || 30;
  const now = nowInTz(business.timezone);
  let date = now.date;
  for (let i = 0; i < 21; i++) {
    let slots = getFreeSlots(date, dur);
    if (date === now.date) slots = slots.filter((t) => t > now.time); // descarta horas ya pasadas de hoy
    if (slots.length) return { date, time: slots[0] };
    date = addDays(date, 1);
  }
  return null;
}

console.log('\n=== Prueba de agendado (sin Gemini) ===\n');

const slot = pickFreeSlot();
if (!slot) {
  console.error('No hay ningun hueco libre en los proximos 21 dias. Revisa el horario del negocio.');
  process.exit(1);
}
console.log(`Hueco libre encontrado: ${slot.date} a las ${slot.time}`);
console.log(`Agendando para "${TEST_NAME}" (tel ${TEST_PHONE})...\n`);

// 1) Agendar por el MISMO camino que usa la IA
const result = await executeTool(
  'create_reservation',
  { client_name: TEST_NAME, date: slot.date, time: slot.time, notes: 'Reserva de prueba automatica' },
  { phone: TEST_PHONE }
);

if (!result.success) {
  console.error('FALLO al agendar:', result.error);
  process.exit(1);
}
console.log('Resultado de create_reservation:');
console.log(JSON.stringify(result, null, 2));

// 2) Comprobar que de verdad quedo guardada en la BD
const { date: today } = nowInTz(getBusiness().timezone);
const guardadas = findUpcomingByPhone(TEST_PHONE, today);
const encontrada = guardadas.find((r) => r.date === slot.date && r.time === slot.time);

console.log('\n--- Verificacion en la base de datos ---');
if (encontrada) {
  console.log('OK: la cita esta guardada en la BD:');
  console.log(`   #${encontrada.id}  ${encontrada.client_name}  ${encontrada.date} ${encontrada.time}  [${encontrada.status}]`);
  console.log('\nEXITO: el bot SI agenda correctamente. Abre el panel para verla en la lista.\n');
} else {
  console.error('ERROR: create_reservation dijo exito pero NO aparece en la BD. Hay un problema de persistencia.\n');
  process.exit(1);
}
