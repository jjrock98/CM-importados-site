import { z } from 'zod';

/**
 * Validación de TODO lo que el panel puede escribir en la configuración.
 *
 * Antes, /api/admin/settings copiaba `...body` tal cual a la base: cualquier
 * columna (y cualquier texto, de cualquier largo) podía escribirse. Ahora cada
 * tabla tiene una lista cerrada de campos (.strict() rechaza los que sobran),
 * con formato y largo máximo. Los campos vacíos se guardan como NULL.
 */

/** "" → null; el resto se valida con `schema`. */
const opt = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    schema.nullable().optional(),
  );

const texto = (max: number) => opt(z.string().trim().max(max, `Máximo ${max} caracteres`));

// Sin caracteres de control ni saltos raros dentro de una línea.
const linea = (max: number) =>
  opt(
    z.string().trim().max(max, `Máximo ${max} caracteres`)
      .refine((v) => !/[\u0000-\u001f\u007f<>]/.test(v), 'Contiene caracteres no permitidos'),
  );

const soloDigitos = (len: number, nombre: string) =>
  opt(
    z.string().trim()
      .transform((v) => v.replace(/[\s.\-]/g, ''))
      .pipe(z.string().regex(new RegExp(`^\\d{${len}}$`), `${nombre}: tienen que ser ${len} dígitos`)),
  );

const urlHttps = (host: RegExp, mensaje: string) =>
  opt(
    z.string().trim().max(600)
      .refine((v) => /^https:\/\//i.test(v) && host.test(v) && !/[\s"'<>]/.test(v), mensaje),
  );

// ── bank_info ────────────────────────────────────────────────────────────────
export const bankSchema = z.strictObject({
  titular:       linea(100),
  cbu:           soloDigitos(22, 'CBU'),
  // Alias bancario: 6 a 20 caracteres, letras, números, punto y guion.
  alias:         opt(z.string().trim().regex(/^[A-Za-z0-9.\-]{6,20}$/, 'Alias: 6 a 20 caracteres (letras, números, punto o guion)')),
  banco:         linea(60),
  tipo_cuenta:   linea(40),
  cuit:          soloDigitos(11, 'CUIT'),
  instrucciones: texto(500),
});

// ── contact_info ─────────────────────────────────────────────────────────────
export const contactSchema = z.strictObject({
  email:     opt(z.string().trim().max(120).pipe(z.email('Email inválido'))),
  telefono:  linea(30),
  whatsapp:  opt(z.string().trim().transform((v) => v.replace(/[\s+\-]/g, '')).pipe(z.string().regex(/^\d{8,15}$/, 'WhatsApp: solo el número, con código de país (8 a 15 dígitos)'))),
  instagram: opt(z.string().trim().max(200).refine(
    (v) => /^@?[A-Za-z0-9._]{1,30}$/.test(v) || /^https:\/\/(www\.)?instagram\.com\/[^\s"'<>]+$/i.test(v),
    'Instagram: @usuario o la URL del perfil',
  )),
  facebook:  urlHttps(/^https:\/\/(www\.|m\.)?(facebook|fb)\.com\//i, 'Facebook: tiene que ser una URL https://facebook.com/…'),
  tiktok:    urlHttps(/^https:\/\/(www\.)?tiktok\.com\//i, 'TikTok: tiene que ser una URL https://tiktok.com/@…'),
  horario:   linea(200),
  direccion: linea(200),
});


/**
 * Google Maps entrega el código completo (<iframe src="URL" width=… ></iframe>).
 * Si se pega todo eso, o la URL con restos de la etiqueta pegados al final
 * (" width="600" …), se extrae solo la URL. La validación estricta se hace después.
 */
export function limpiarUrlMapa(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  const texto = v.trim();
  const desdeSrc = texto.match(/src\s*=\s*["']([^"']+)["']/i);
  if (desdeSrc) return desdeSrc[1].trim();
  const corte = texto.search(/["'\s<>]/);
  return corte > 0 ? texto.slice(0, corte) : texto;
}

// ── location_info ────────────────────────────────────────────────────────────
const YT = /^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i;
export const locationSchema = z.strictObject({
  mapa_iframe_url: z.preprocess(limpiarUrlMapa, urlHttps(/^https:\/\/www\.google\.com\/maps\/embed\?/i, 'El mapa tiene que ser la URL de "Insertar mapa" de Google Maps (https://www.google.com/maps/embed?…), solo la URL, sin <iframe>')),
  descripcion:     texto(600),
  video1_url:      urlHttps(YT, 'Video 1: tiene que ser un enlace de YouTube'),
  video1_titulo:   linea(100),
  video2_url:      urlHttps(YT, 'Video 2: tiene que ser un enlace de YouTube'),
  video2_titulo:   linea(100),
});

export const TABLE_SCHEMAS = {
  bank_info:     bankSchema,
  contact_info:  contactSchema,
  location_info: locationSchema,
} as const;

export type SingleRowTable = keyof typeof TABLE_SCHEMAS;

// ── site_settings (clave → valor): lista cerrada de claves editables ─────────
export const SITE_SETTING_SCHEMAS: Record<string, z.ZodType<string>> = {
  mantenimiento:                  z.enum(['true', 'false']),
  mantenimiento_mensaje:          z.string().trim().max(300),
  retencion_horas_transferencia:  z.string().trim().regex(/^\d{1,3}$/, 'Tiene que ser un número entero')
    .refine((v) => Number(v) >= 1 && Number(v) <= 720, 'Entre 1 y 720 horas'),
  nombre_tienda:                  z.string().trim().min(2, 'Mínimo 2 caracteres').max(60),
  descripcion_tienda:             z.string().trim().max(300),
};

/** Tablas cuya edición exige haber confirmado el código 2FA hace pocos minutos. */
export const STEP_UP_TABLES: readonly string[] = ['bank_info'];

export const ALLOWED_TABLES = [...Object.keys(TABLE_SCHEMAS), 'site_settings'] as const;