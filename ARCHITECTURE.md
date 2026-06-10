# Arquitectura — Reservas Bot

## Visión general

El sistema tiene tres capas que trabajan en paralelo:

1. **Bot WhatsApp** — recibe mensajes de clientes y responde con IA
2. **Panel web** — muestra las reservas en tiempo real al dueño
3. **Capa de datos** — SQLite como fuente de verdad compartida entre las dos anteriores

```
┌─────────────────────────────────────────────────────────────────┐
│                        CLIENTE EXTERNO                          │
│                                                                 │
│   Teléfono (WhatsApp)          Navegador (Panel web)           │
└────────────┬───────────────────────────┬────────────────────────┘
             │ mensajes WA                │ HTTP / Socket.IO
             ▼                            ▼
┌─────────────────────────────────────────────────────────────────┐
│                         server.js                               │
│                                                                 │
│   ┌──────────────┐    ┌─────────────────┐    ┌──────────────┐  │
│   │  whatsapp.js │    │   Express API   │    │  realtime.js │  │
│   │  (Baileys)   │    │   + auth.js     │    │  (Socket.IO) │  │
│   └──────┬───────┘    └────────┬────────┘    └──────▲───────┘  │
│          │                     │                     │          │
│          ▼                     ▼                     │ eventos  │
│   ┌──────────────┐    ┌─────────────────┐            │          │
│   │  ai/gemini   │    │  src/services/  │────────────┘          │
│   │  + tools.js  │───▶│  reservations   │                       │
│   └──────────────┘    │  availability   │                       │
│                        └────────┬────────┘                       │
│                                 ▼                                │
│                        ┌─────────────────┐                       │
│                        │    src/db/      │                       │
│                        │  (SQLite 3)     │                       │
│                        └─────────────────┘                       │
└─────────────────────────────────────────────────────────────────┘
```

---

## Componentes

### server.js — Orquestador de arranque

Punto de entrada único. Inicializa en orden:

1. Carga configuración (`config.js`)
2. Inicializa SQLite y corre el schema/seed (`db/index.js`)
3. Configura Express (middlewares, rutas públicas y protegidas)
4. Inicia Socket.IO (`realtime.js`)
5. Conecta a WhatsApp en background (`whatsapp.js`)
6. Escucha en el puerto configurado

### src/whatsapp.js — Cliente Baileys

Gestiona la conexión con WhatsApp Web mediante el protocolo reverse-engineered de Baileys. Puntos clave:

- La sesión se guarda en `auth_info_baileys/` — en reinicios se reconecta sin QR
- Cada chat tiene su propia cola de mensajes (evita race conditions si llegan mensajes rápidos)
- Detecta tipo de mensaje (texto plano, extendido, audio) y extrae el texto
- Ignora grupos, actualizaciones de estado y mensajes propios
- Emite QR como data-URL vía Socket.IO para mostrarlo en el panel

### src/ai/gemini.js — Motor de conversación

Gestiona el chat multi-turno con Gemini. Por cada mensaje entrante:

1. Recupera historial del teléfono (`conversation.js`)
2. Construye el *system prompt* con: nombre del negocio, zona horaria, horario de apertura y disponibilidad real de los próximos días
3. Envía el mensaje a Gemini con las tool definitions
4. **Bucle de tool-calls** (máx. 6 iteraciones):
   - Si Gemini devuelve `functionCall`, ejecuta la herramienta
   - Envía el resultado a Gemini como `functionResponse`
   - Repite hasta que devuelva texto plano
5. Guarda el historial actualizado
6. Devuelve la respuesta de texto al bot

La disponibilidad se inyecta en el prompt para evitar llamadas innecesarias a `check_availability`.

### src/ai/tools.js — Herramientas IA

Gemini puede llamar a cuatro herramientas:

| Herramienta | Parámetros | Qué hace |
|---|---|---|
| `check_availability` | `date`, `time` | Devuelve si el slot está libre y alternativas cercanas |
| `create_reservation` | `client_name`, `date`, `time`, `notes?` | Valida y crea la reserva en SQLite |
| `cancel_reservation` | `date` | Cancela la reserva del cliente en esa fecha |
| `get_my_reservations` | — | Lista las citas futuras del cliente |

### src/services/availability.js — Cálculo de disponibilidad

Dos funciones principales:

- **`getCandidateSlots(date, durationMin)`** — genera todos los posibles inicios de turno para ese día según el horario de apertura y el intervalo de slot (por defecto 30 min)
- **`getFreeSlots(date, durationMin)`** — filtra los slots candidatos eliminando los que solapan con reservas `pending` o `confirmed` existentes

### src/services/reservations.js — Lógica de negocio

- **`createReservation(data, phone)`** — valida (nombre, fecha futura, slot libre), inserta en DB, hace upsert del cliente y emite `reservation:new` por Socket.IO
- **`setStatus(id, status)`** — transiciona el estado y emite `reservation:update`

Estados válidos: `pending` → `confirmed` / `cancelled` / `done`

### src/realtime.js — Panel en vivo

Socket.IO con autenticación por cookie. El navegador se conecta una vez y recibe eventos push:

- `wa:qr` — nuevo QR para escanear (primera conexión o sesión expirada)
- `wa:status` — estado de la conexión WhatsApp (`connecting`, `open`, `close`)
- `reservation:new` — nueva reserva creada (desde WhatsApp o panel)
- `reservation:update` — reserva actualizada (cambio de estado)

### src/db/ — Capa de persistencia

Tres módulos de acceso a datos sobre SQLite síncrono (`better-sqlite3`):

- `reservations.js` — CRUD de reservas, queries por fecha/teléfono/estado
- `services.js` — lista de servicios activos, servicio por defecto
- `clients.js` — upsert de cliente por teléfono, lookup

`index.js` crea las tablas si no existen y ejecuta el seed en el primer arranque.

---

## Flujo completo: reserva por WhatsApp

```
1. Cliente escribe "quiero cita para mañana"
        ↓
2. Baileys recibe el mensaje, lo encola por chat
        ↓
3. handleIncomingMessage(phone, text) [gemini.js]
        ↓
4. Gemini razona con disponibilidad del prompt
   → propone slot sin llamar herramientas (prompt caching)
        ↓
5. Cliente confirma: "sí, a las 10"
        ↓
6. Gemini llama create_reservation({name:"Juan", date:"2026-06-11", time:"10:00"})
        ↓
7. tools.js → services/reservations.js → db/reservations.js
   → INSERT INTO reservations ...
        ↓
8. reservations.js emite reservation:new via Socket.IO
        ↓
9. Panel web recibe el evento → fila nueva en tabla + beep sonoro
        ↓
10. Gemini devuelve texto de confirmación → Baileys responde al cliente
```

---

## Base de datos (SQLite)

### business
Configuración del negocio. Una sola fila. Se actualiza desde `.env` en cada arranque.

| Columna | Tipo | Descripción |
|---|---|---|
| `name` | TEXT | Nombre del negocio |
| `timezone` | TEXT | IANA timezone |
| `opening_hours` | TEXT | JSON: `{ "mon": [["09:00","14:00"]], ... }` |
| `slot_minutes` | INTEGER | Duración de un turno (default 30) |

### services
Servicios ofrecidos. Cada servicio tiene duración propia.

| Columna | Tipo | Descripción |
|---|---|---|
| `name` | TEXT | Nombre del servicio |
| `duration_min` | INTEGER | Duración en minutos |
| `price` | REAL | Precio opcional |
| `active` | INTEGER | Soft-delete flag |

### clients
Clientes identificados por su número de teléfono WhatsApp.

| Columna | Tipo | Descripción |
|---|---|---|
| `phone` | TEXT UNIQUE | Número extraído del JID de Baileys |
| `name` | TEXT | Nombre (upsert en primera reserva) |

### reservations
Tabla principal. Índices en `date`, `status` y `client_phone`.

| Columna | Tipo | Descripción |
|---|---|---|
| `client_name` | TEXT | Nombre del cliente |
| `client_phone` | TEXT | Teléfono |
| `service_name` | TEXT | Nombre del servicio (desnormalizado) |
| `date` | TEXT | `YYYY-MM-DD` |
| `time` | TEXT | `HH:mm` (hora de inicio) |
| `end_time` | TEXT | `HH:mm` (calculado: time + duration) |
| `status` | TEXT | `pending` / `confirmed` / `cancelled` / `done` |
| `source` | TEXT | `whatsapp` / `panel` / `manual` |

---

## Decisiones de diseño

**¿Por qué SQLite y no PostgreSQL?**  
El caso de uso es un solo negocio pequeño con pocos accesos concurrentes. SQLite es suficiente, elimina la dependencia de un servidor de base de datos y hace que el setup sea trivial (un archivo).

**¿Por qué mejor-sqlite3 (síncrono) y no el módulo async?**  
Con Baileys y Gemini ya manejando concurrencia, usar SQLite síncrono simplifica el código de la capa de datos sin impacto real en el rendimiento para este volumen.

**¿Por qué inyectar disponibilidad en el prompt en lugar de siempre llamar a `check_availability`?**  
Reduce el número de tool-calls por conversación, lo que es importante en el plan gratuito de Gemini que tiene límite diario de peticiones.

**¿Por qué cola de mensajes por chat en Baileys?**  
Si un usuario envía dos mensajes rápidos, sin cola podrían procesarse en paralelo y crear dos reservas duplicadas. La cola garantiza procesamiento secuencial por conversación.
