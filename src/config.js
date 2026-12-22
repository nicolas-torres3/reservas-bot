import 'dotenv/config';

// Valida la zona horaria IANA; si es invalida, avisa y usa un valor por defecto.
function safeTz(tz) {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return tz;
  } catch {
    console.warn(
      `[config] Zona horaria invalida: "${tz}". Usando "Europe/Madrid". ` +
      `Usa un nombre IANA, p. ej. America/Santiago (Chile), America/Mexico_City, Europe/Madrid.`
    );
    return 'Europe/Madrid';
  }
}

// Sin valores por defecto: este repositorio es publico, asi que cualquier clave escrita aqui la
// conoce todo el mundo. Con SESSION_SECRET conocido se falsifica la cookie y se entra sin clave.
const PUBLICADAS = ['admin', 'cambia-esta-clave', 'mipassword', 'dev-insecure-secret-change-me', 'pon-aqui-una-cadena-larga-y-aleatoria'];
function requerido(nombre, minimo) {
  const valor = (process.env[nombre] || '').trim();
  if (valor.length < minimo || PUBLICADAS.includes(valor)) {
    throw new Error(`[config] Define ${nombre} en .env con un valor propio de al menos ${minimo} caracteres (ver .env.example).`);
  }
  return valor;
}

export const config = {
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 3000,
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
  panelPassword: requerido('PANEL_PASSWORD', 8),
  sessionSecret: requerido('SESSION_SECRET', 32),
  businessTz: safeTz(process.env.BUSINESS_TZ || 'Europe/Madrid'),
  businessName: process.env.BUSINESS_NAME || 'Mi Peluqueria',
};

export const hasGemini = Boolean(config.geminiApiKey);
