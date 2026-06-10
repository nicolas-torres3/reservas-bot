/* Panel de reservas — cliente en tiempo real (Socket.IO) */

const $ = (sel) => document.querySelector(sel);
const rowsEl = $('#rows');
const emptyEl = $('#empty');
let currentFilter = 'today';

/* ---------- Utilidades ---------- */
function fmtDate(iso) {
  // iso: YYYY-MM-DD -> DD/MM
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}`;
}
function fmtPhone(p) {
  const digits = String(p || '').replace(/\D/g, '');
  return digits ? `+${digits}` : '';
}
const STATUS_LABEL = {
  pending: 'Pendiente',
  confirmed: 'Confirmada',
  cancelled: 'Cancelada',
  done: 'Hecha',
};
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}
function initials(name) {
  const p = String(name || '').trim().split(/\s+/);
  return (((p[0] || '')[0] || '') + ((p[1] || '')[0] || '')).toUpperCase() || '?';
}
const AVATAR_CLASSES = ['av-blue', 'av-green', 'av-yellow', 'av-red'];
function avatarClass(s) {
  let h = 0;
  for (const c of String(s || '')) h = (h + c.charCodeAt(0)) % AVATAR_CLASSES.length;
  return AVATAR_CLASSES[h];
}

/* ---------- Sonido de aviso (sin fichero, via Web Audio) ---------- */
let audioCtx = null;
function beep() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.connect(g); g.connect(audioCtx.destination);
    o.type = 'sine';
    o.frequency.setValueAtTime(880, audioCtx.currentTime);
    o.frequency.setValueAtTime(1175, audioCtx.currentTime + 0.12);
    g.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.18, audioCtx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.32);
    o.start();
    o.stop(audioCtx.currentTime + 0.34);
  } catch { /* el navegador puede bloquear audio hasta la 1a interaccion */ }
}

/* ---------- Toasts ---------- */
function toast(title, sub) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<strong>${esc(title)}</strong><span>${esc(sub)}</span>`;
  $('#toasts').appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity .4s, transform .4s';
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    setTimeout(() => el.remove(), 420);
  }, 5000);
}

/* ---------- Render de reservas ---------- */
function renderRows(list, highlightId) {
  rowsEl.innerHTML = '';
  if (!list.length) {
    emptyEl.hidden = false;
    return;
  }
  emptyEl.hidden = true;
  for (const r of list) {
    rowsEl.appendChild(buildRow(r, r.id === highlightId));
  }
}

function buildRow(r, highlight) {
  const tr = document.createElement('tr');
  tr.dataset.id = r.id;
  if (r.status === 'cancelled') tr.classList.add('row-cancelled');
  if (highlight) tr.classList.add('row-new');
  tr.innerHTML = `
    <td><div class="client"><span class="avatar ${avatarClass(r.client_name)}">${esc(initials(r.client_name))}</span><span class="cell-name">${esc(r.client_name)}</span></div></td>
    <td class="cell-mono">${esc(fmtPhone(r.client_phone))}</td>
    <td>${esc(r.service_name)}</td>
    <td class="cell-mono">${esc(fmtDate(r.date))}</td>
    <td class="cell-mono">${esc(r.time)}</td>
    <td><span class="badge status-${esc(r.status)}">${esc(STATUS_LABEL[r.status] || r.status)}</span></td>
    <td class="td-actions">${actionsFor(r)}</td>
  `;
  return tr;
}

function actionsFor(r) {
  if (r.status === 'cancelled' || r.status === 'done') return '<span class="muted">&mdash;</span>';
  const buttons = [];
  if (r.status === 'pending') {
    buttons.push(`<button class="icon-btn ok" data-act="confirmed" data-id="${r.id}" title="Confirmar"><i class="ph ph-check"></i></button>`);
  }
  buttons.push(`<button class="icon-btn ok" data-act="done" data-id="${r.id}" title="Marcar como hecha"><i class="ph ph-check-circle"></i></button>`);
  buttons.push(`<button class="icon-btn no" data-act="cancelled" data-id="${r.id}" title="Cancelar"><i class="ph ph-x"></i></button>`);
  return `<div class="row-actions">${buttons.join('')}</div>`;
}

/* ---------- Datos ---------- */
async function loadTable(highlightId) {
  try {
    const res = await fetch(`/api/reservations?filter=${currentFilter}`);
    if (res.status === 401) return (window.location.href = '/login');
    const list = await res.json();
    renderRows(list, highlightId);
  } catch (e) {
    console.error('No se pudieron cargar las reservas', e);
  }
}

async function loadMetrics() {
  try {
    const res = await fetch('/api/reservations?filter=today');
    if (!res.ok) return;
    const list = await res.json();
    const active = list.filter((r) => r.status !== 'cancelled');
    const pending = list.filter((r) => r.status === 'pending');
    $('#mToday').textContent = active.length;
    $('#mPending').textContent = pending.length;
    const upcoming = active
      .filter((r) => r.status !== 'done')
      .sort((a, b) => a.time.localeCompare(b.time));
    $('#mNext').textContent = upcoming.length ? `${upcoming[0].time} · ${upcoming[0].client_name}` : '—';
  } catch { /* noop */ }
}

function refresh(highlightId) {
  loadMetrics();
  loadTable(highlightId);
}

/* ---------- Conexion WhatsApp (QR / estado) ---------- */
const QR_INSTRUCTIONS = `
  <ol>
    <li>Abre WhatsApp en tu telefono.</li>
    <li>Entra en Ajustes &rsaquo; Dispositivos vinculados.</li>
    <li>Pulsa "Vincular un dispositivo".</li>
    <li>Escanea este codigo QR.</li>
  </ol>`;

function renderConnect(state, qr) {
  const card = $('#connectCard');
  if (state === 'connected') {
    card.innerHTML = `
      <div class="connect-status ok">
        <i class="ph ph-whatsapp-logo"></i>
        <p><strong>WhatsApp conectado.</strong> Las reservas entraran aqui automaticamente.</p>
      </div>`;
    return;
  }
  if (qr) {
    card.innerHTML = `
      <div class="connect-inner">
        <div class="qr-box"><img src="${qr}" alt="Codigo QR de WhatsApp" /></div>
        <div class="connect-copy">
          <h3>Vincula tu WhatsApp</h3>
          <p class="muted">Escanea el codigo para conectar el numero del negocio.</p>
          ${QR_INSTRUCTIONS}
        </div>
      </div>`;
    return;
  }
  card.innerHTML = `
    <div class="connect-status">
      <span class="spinner"></span>
      <p>${state === 'disconnected' ? 'WhatsApp desconectado. Reconectando&hellip;' : 'Generando codigo QR&hellip;'}</p>
    </div>`;
}

function setWaBadge(state) {
  const badge = $('#waBadge');
  const label = $('#waLabel');
  badge.className = 'badge';
  if (state === 'connected') { badge.classList.add('wa-connected'); label.textContent = 'WhatsApp conectado'; }
  else if (state === 'qr') { badge.classList.add('wa-qr'); label.textContent = 'Escanea el QR'; }
  else if (state === 'disconnected') { badge.classList.add('wa-off'); label.textContent = 'Desconectado'; }
  else { badge.classList.add('badge-muted'); label.textContent = 'Conectando…'; }
}

/* ---------- Socket.IO ---------- */
let lastQr = null;
const socket = io();

socket.on('connect_error', (err) => {
  if (String(err.message).includes('unauthorized')) window.location.href = '/login';
});
socket.on('wa:qr', (dataUrl) => { lastQr = dataUrl; renderConnect('qr', dataUrl); });
socket.on('wa:status', (state) => {
  setWaBadge(state);
  renderConnect(state, state === 'qr' ? lastQr : null);
});
socket.on('reservation:new', (r) => {
  beep();
  toast('Nueva reserva', `${r.client_name} · ${fmtDate(r.date)} a las ${r.time}`);
  refresh(r.id);
});
socket.on('reservation:update', () => refresh());

/* ---------- Acciones de usuario ---------- */
rowsEl.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const { id, act } = btn.dataset;
  btn.disabled = true;
  try {
    const res = await fetch(`/api/reservations/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: act }),
    });
    if (res.status === 401) return (window.location.href = '/login');
    if (!res.ok) { btn.disabled = false; return; }
    // El evento reservation:update tambien refrescara, pero refrescamos ya para feedback inmediato.
    refresh();
  } catch {
    btn.disabled = false;
  }
});

$('#tabs').addEventListener('click', (e) => {
  const tab = e.target.closest('.tab');
  if (!tab) return;
  document.querySelectorAll('.tab').forEach((t) => t.classList.remove('is-active'));
  tab.classList.add('is-active');
  currentFilter = tab.dataset.filter;
  loadTable();
});

$('#logoutBtn').addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST' });
  window.location.href = '/login';
});

/* ---------- Init ---------- */
(async function init() {
  try {
    const res = await fetch('/api/business');
    if (res.status === 401) return (window.location.href = '/login');
    const b = await res.json();
    if (b?.name) { $('#bizName').textContent = b.name; document.title = `${b.name} · Reservas`; }
  } catch { /* noop */ }
  refresh();
})();
