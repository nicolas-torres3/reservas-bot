# Reservas Bot

> Bot de WhatsApp con IA para gestionar reservas de una peluquería (o cualquier negocio de citas), con panel web en tiempo real.

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express)
![Gemini](https://img.shields.io/badge/Gemini-2.0_Flash-4285F4?logo=google)
![License](https://img.shields.io/badge/license-MIT-blue)

---

## ¿Qué es esto?

Reservas Bot es un sistema autónomo de gestión de citas que tus clientes reservan simplemente enviando un WhatsApp. Un bot con Gemini conversa en lenguaje natural, comprueba disponibilidad real y confirma la cita en segundos. El dueño del negocio ve todo en un panel web que se actualiza solo (sin refrescar), con avisos sonoros en cada nueva reserva.

Todo corre en un solo proceso Node.js, sin bases de datos en la nube ni servidores externos: solo un archivo SQLite en tu máquina.

## Tecnologías

- **Bot WhatsApp:** [@whiskeysockets/Baileys](https://github.com/WhiskeySockets/Baileys) — vinculación por QR, sesión persistente
- **IA:** Google Gemini 2.0 Flash (function calling) — conversación natural + gestión de citas
- **Backend:** Node.js >= 20 + Express 5
- **Base de datos:** SQLite (`better-sqlite3`) — un archivo, sin servidor
- **Panel en vivo:** Socket.IO — actualizaciones en tiempo real sin polling
- **Auth panel:** sesión por cookie firmada (no JWT, sin dependencias extra)

## Prerrequisitos

- **Node.js >= 20** — ya incluido como portable en `runtime/` (no necesitas instalar nada)
- **Clave API de Gemini** (gratuita): https://aistudio.google.com/apikey
- **Número de WhatsApp** dedicado para el negocio (se recomienda uno de prueba, no el personal)

## Instalación

Las dependencias y el runtime portable **ya están instalados** en el repositorio. Solo configura el `.env`:

```bash
cp .env.example .env
```

Edita `.env` con tus valores (ver tabla más abajo) y arranca:

```bash
# Windows — doble clic en iniciar.bat
# O desde terminal:
npm start
```

Abre **http://localhost:3000**, inicia sesión y escanea el QR desde tu teléfono:  
WhatsApp > Ajustes > Dispositivos vinculados > Vincular un dispositivo.

Cuando el estado cambie a **WhatsApp conectado**, el bot ya recibe mensajes.

## Variables de entorno

| Variable | Descripción | Ejemplo |
|---|---|---|
| `GEMINI_API_KEY` | Clave de la API de Gemini (obligatoria) | `AIzaSyA...` |
| `GEMINI_MODEL` | Modelo a usar | `gemini-2.0-flash` |
| `PORT` | Puerto del servidor | `3000` |
| `PANEL_PASSWORD` | Contraseña para acceder al panel (obligatoria, mínimo 8 caracteres) | una frase propia |
| `SESSION_SECRET` | Secreto para firmar cookies (obligatorio, mínimo 32 caracteres) | el comando está en `.env.example` |
| `NODE_ENV` | `production` en el servidor con HTTPS: la cookie solo viaja cifrada | `production` |
| `TRUST_PROXY` | Proxies delante de la app, para limitar intentos por IP real | `1` con Caddy o nginx |
| `BUSINESS_TZ` | Zona horaria IANA del negocio | `America/Santiago` |
| `BUSINESS_NAME` | Nombre del negocio (seed inicial de DB) | `Barberia Lopez` |

> Si cambias `BUSINESS_NAME` o `BUSINESS_TZ` después del primer arranque, borra `data/reservas.db` para que el seed se regenere con los nuevos datos.

## Estructura del proyecto

```
reservas-bot/
├── server.js              # Punto de entrada: Express + Socket.IO + arranque
├── iniciar.bat            # Lanzador Windows con Node portable
├── .env.example           # Plantilla de variables de entorno
├── test-agenda.js         # Test rápido: crea una reserva sin Gemini
│
├── src/
│   ├── config.js          # Carga .env, valida timezone
│   ├── auth.js            # Sesión cookie, login/logout
│   ├── whatsapp.js        # Cliente Baileys, cola de mensajes
│   ├── realtime.js        # Servidor Socket.IO, eventos en vivo
│   ├── conversation.js    # Historial de chat por teléfono (TTL 2h)
│   ├── ai/
│   │   ├── gemini.js      # Chat con Gemini, bucle de tool-calls
│   │   └── tools.js       # Definición e implementación de herramientas IA
│   ├── db/
│   │   ├── index.js       # Setup SQLite, schema, seed inicial
│   │   ├── reservations.js
│   │   ├── services.js
│   │   └── clients.js
│   ├── services/
│   │   ├── availability.js  # Cálculo de slots libres
│   │   └── reservations.js  # Crear/actualizar citas, emitir eventos
│   └── util/
│       └── time.js          # Fechas y horas con timezone
│
└── public/
    ├── index.html         # Dashboard principal
    ├── login.html
    ├── css/styles.css
    └── js/app.js          # Cliente Socket.IO, render tabla, acciones
```

## Scripts disponibles

| Comando | Descripción |
|---|---|
| `npm start` | Inicia el servidor |
| `npm run dev` | Inicia con `--watch` (reinicio automático al guardar) |

## API

El panel usa una API REST interna. Ver [API.md](API.md) para el detalle completo.

| Método | Ruta | Descripción |
|---|---|---|
| `POST` | `/api/login` | Iniciar sesión en el panel |
| `GET` | `/api/reservations` | Listar reservas (filtro: `today`, `week`, `all`) |
| `PATCH` | `/api/reservations/:id` | Actualizar estado de una reserva |
| `GET` | `/api/services` | Listar servicios activos |
| `GET` | `/api/business` | Datos del negocio (nombre, horario, timezone) |

## Arquitectura

Ver [ARCHITECTURE.md](ARCHITECTURE.md) para el diagrama completo de flujo y descripción de componentes.

Resumen del flujo de un mensaje entrante:

```
Cliente WhatsApp
     ↓
Baileys (whatsapp.js) — cola por chat
     ↓
Gemini + tool-calls (ai/gemini.js + ai/tools.js)
     ↓                        ↓
Responde al cliente      Escribe en SQLite
                              ↓
                     Socket.IO emite reservation:new
                              ↓
                     Panel web se actualiza solo
```

## Configurar el negocio

Los datos del negocio (nombre, horario, servicios) viven en `data/reservas.db`. El seed inicial crea:

- Horario: L-V 09:00–14:00 y 16:00–20:00 · Sábado 09:00–14:00 · Domingo cerrado
- Servicio por defecto: "Corte de pelo" (30 min), slots de 30 min

Para cambiar el horario o los servicios, edita el seed en `src/db/index.js` y borra `data/reservas.db` para que se regenere, o modifica las filas directamente con cualquier visor de SQLite.

## Despliegue 24/7

El bot necesita un proceso siempre activo. La opción más sencilla para un negocio pequeño es un VPS barato (DigitalOcean, Hetzner) gestionado con `pm2`:

```bash
npm install -g pm2
pm2 start server.js --name reservas-bot
pm2 save && pm2 startup
```

El puerto por defecto es `3000`. Ponle Nginx por delante si necesitas HTTPS.

## Límite del plan gratuito de Gemini

El plan gratuito tiene un límite diario de peticiones relativamente bajo. El proyecto usa `gemini-2.0-flash` e inyecta la disponibilidad en el prompt para minimizar llamadas por reserva. Si el bot responde *"el asistente ha alcanzado su límite por hoy"*:

- Espera al reinicio de cuota (medianoche hora del Pacífico), o
- Activa la facturación en Google AI Studio — Gemini Flash es muy barato (céntimos al mes para un negocio pequeño).

## Advertencia sobre WhatsApp

Baileys usa la API no oficial de WhatsApp Web. Un uso automatizado abusivo puede provocar el baneo del número. Usa un número dedicado al negocio y no envíes mensajes masivos.

## Licencia

MIT © 2025
