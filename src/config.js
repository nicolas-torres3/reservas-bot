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

export const config = {
  port: Number(process.env.PORT) || 3000,
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
  panelPassword: process.env.PANEL_PASSWORD || 'admin',
  sessionSecret: process.env.SESSION_SECRET || 'dev-insecure-secret-change-me',
  businessTz: safeTz(process.env.BUSINESS_TZ || 'Europe/Madrid'),
  businessName: process.env.BUSINESS_NAME || 'Mi Peluqueria',
};

export const hasGemini = Boolean(config.geminiApiKey);
