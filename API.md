# API — Reservas Bot

El panel web consume una API REST interna y se suscribe a eventos Socket.IO. Todas las rutas REST (excepto login y estáticos) requieren autenticación por cookie.

## Autenticación

La sesión se gestiona con una cookie firmada (`rb_session`). Se obtiene haciendo POST a `/api/login`.

Las rutas protegidas devuelven `401` si no hay sesión válida.

---

## REST Endpoints

### POST /api/login

Inicia sesión en el panel.

**Body (JSON):**
```json
{ "password": "tu-password" }
```

**Respuestas:**
- `200` — sesión creada, cookie `rb_session` establecida
  ```json
  { "ok": true }
  ```
- `401` — contraseña incorrecta
  ```json
  { "error": "Unauthorized" }
  ```

---

### POST /api/logout

Cierra la sesión y borra la cookie.

**Respuesta:**
- `200`
  ```json
  { "ok": true }
  ```

---

### GET /api/business

Devuelve la configuración del negocio.

**Respuesta `200`:**
```json
{
  "name": "Barberia Lopez",
  "timezone": "America/Santiago",
  "slot_minutes": 30,
  "opening_hours": {
    "mon": [["09:00", "14:00"], ["16:00", "20:00"]],
    "tue": [["09:00", "14:00"], ["16:00", "20:00"]],
    "wed": [["09:00", "14:00"], ["16:00", "20:00"]],
    "thu": [["09:00", "14:00"], ["16:00", "20:00"]],
    "fri": [["09:00", "14:00"], ["16:00", "20:00"]],
    "sat": [["09:00", "14:00"]],
    "sun": []
  }
}
```

---

### GET /api/services

Lista los servicios activos del negocio.

**Respuesta `200`:**
```json
[
  { "id": 1, "name": "Corte de pelo", "duration_min": 30, "price": null }
]
```

---

### GET /api/reservations

Lista reservas filtradas.

**Query params:**
| Parámetro | Valores | Default |
|---|---|---|
| `filter` | `today` / `week` / `all` | `today` |

**Respuesta `200`:**
```json
[
  {
    "id": 42,
    "client_name": "Juan Pérez",
    "client_phone": "56912345678",
    "service_name": "Corte de pelo",
    "date": "2026-06-11",
    "time": "10:00",
    "end_time": "10:30",
    "status": "pending",
    "notes": null,
    "source": "whatsapp",
    "created_at": "2026-06-10T14:32:00"
  }
]
```

---

### PATCH /api/reservations/:id

Actualiza el estado de una reserva.

**Body (JSON):**
```json
{ "status": "confirmed" }
```

**Valores válidos de `status`:** `pending` · `confirmed` · `cancelled` · `done`

**Respuestas:**
- `200`
  ```json
  { "ok": true }
  ```
- `404` — reserva no encontrada
- `400` — estado inválido

---

## Eventos Socket.IO

La conexión Socket.IO también requiere autenticación (valida la misma cookie de sesión en el handshake).

### Eventos del servidor → cliente

| Evento | Cuándo se emite | Payload |
|---|---|---|
| `wa:qr` | Al generar un nuevo QR de vinculación | `{ qr: "data:image/png;base64,..." }` |
| `wa:status` | Al cambiar el estado de la conexión WA | `{ status: "connecting" \| "open" \| "close" }` |
| `reservation:new` | Al crear una reserva nueva | Objeto reserva completo (misma forma que GET /api/reservations) |
| `reservation:update` | Al cambiar el estado de una reserva | `{ id: 42, status: "confirmed" }` |

### Uso en el cliente (ejemplo)

```js
const socket = io();

socket.on('reservation:new', (reservation) => {
  // Nueva fila en la tabla + beep
});

socket.on('reservation:update', ({ id, status }) => {
  // Actualizar badge de estado en la fila id
});

socket.on('wa:qr', ({ qr }) => {
  // Mostrar <img src={qr}> en el panel
});

socket.on('wa:status', ({ status }) => {
  // Actualizar badge de conexión en el header
});
```
