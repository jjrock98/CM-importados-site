/**
 * Content-Security-Policy compartida entre next.config.js (tienda pública)
 * y src/proxy.ts (panel /admin, con nonce por request).
 *
 * Es un .js en CommonJS a propósito: next.config.js no puede importar
 * TypeScript, y así las listas de dominios permitidos viven en UN solo lugar
 * (antes habría que mantener dos copias que se desincronizan).
 *
 * Las dos políticas son iguales salvo por `script-src`:
 *  - Tienda: 'unsafe-inline' + 'unsafe-eval' (hoy hacen falta para los scripts
 *    inline de Next, Pixel, Clarity y el widget de Tawk; sacarlos obliga a
 *    renderizar TODAS las páginas de forma dinámica, y eso mata el
 *    caché/ISR de la tienda).
 *  - Estricta (admin y páginas con datos personales o de pago): nonce por
 *    request + 'strict-dynamic'. Un <script> inyectado por un XSS no tiene el
 *    nonce, así que el navegador no lo ejecuta. Esas páginas ya dependen de
 *    la sesión, así que acá el nonce no cuesta caché; el catálogo público
 *    sigue estático (ver STRICT_ROUTES).
 *
 * Trusted Types (mitigación de XSS basado en DOM): `require-trusted-types-for
 * 'script'` hace que el navegador rechace asignar strings a los "sinks"
 * peligrosos (innerHTML, script.src, eval…) salvo que pasen por una política.
 * Se despliega primero en modo report-only (ver buildCspHeaders).
 */

const { THEME_INIT_HASH } = require('./themeInit');
const isDev = process.env.NODE_ENV !== 'production';

const SCRIPT_HOSTS = [
  'https://sdk.mercadopago.com',
  'https://embed.tawk.to',
  'https://va.vercel-scripts.com',
  'https://challenges.cloudflare.com',
  'https://www.clarity.ms',
  'https://scripts.clarity.ms',
  'https://*.googletagmanager.com',
  // Reseñas de Clientes de Google (insignia + invitación a la encuesta)
  'https://apis.google.com',
  'https://www.gstatic.com',
];

/**
 * Dominio hermano del sitio (con/sin www). 'self' solo cubre el host exacto:
 * si alguna imagen está guardada con la otra variante (https://mc-importados.shop
 * vs https://www.mc-importados.shop) el navegador la bloquea. Los reportes de
 * CSP mostraron justamente eso en /carrito.
 */
function siblingOrigin() {
  try {
    const u = new URL(process.env.NEXT_PUBLIC_APP_URL || '');
    if (u.protocol !== 'https:') return '';
    const other = u.hostname.startsWith('www.') ? u.hostname.slice(4) : `www.${u.hostname}`;
    // Los DOS: el de NEXT_PUBLIC_APP_URL y su variante. 'self' es el host que
    // está sirviendo la página (que puede ser cualquiera de los dos), y las URLs
    // absolutas que arma el sitio salen de NEXT_PUBLIC_APP_URL.
    return `https://${u.hostname} https://${other}`;
  } catch {
    return '';
  }
}

function buildCsp(scriptSrc, extra = []) {
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://embed.tawk.to",
    // tawk.to inyecta la fuente de íconos del widget (@font-face) directo en
    // el <head> del documento principal, no dentro de su iframe: sin estos
    // orígenes los íconos del chat se ven como cuadrados vacíos.
    "font-src 'self' https://fonts.gstatic.com https://embed.tawk.to https://*.tawk.to",
    `img-src 'self' data: blob: ${siblingOrigin()} https://*.supabase.co https://lh3.googleusercontent.com https://*.tawk.to https://*.clarity.ms https://c.bing.com https://*.google-analytics.com https://*.googletagmanager.com https://*.g.doubleclick.net https://www.google.com https://www.gstatic.com`.replace('  ', ' '),
    "frame-src 'self' https://apis.google.com https://www.mercadopago.com https://www.mercadopago.com.ar https://www.youtube.com https://www.google.com https://tawk.to https://embed.tawk.to https://challenges.cloudflare.com",
    // Sentry (monitoreo de errores): los 3 hosts cubren las regiones global, EE.UU. y UE del DSN.
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.mercadopago.com https://*.tawk.to wss://*.tawk.to https://challenges.cloudflare.com https://*.clarity.ms https://c.bing.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://*.googletagmanager.com https://*.g.doubleclick.net https://www.google.com https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.ingest.de.sentry.io",
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    // Nadie embebe este sitio en un iframe (los únicos <iframe> de la app son
    // YouTube y Google Maps, de salida). Reemplaza al viejo X-Frame-Options.
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    // Todo se pide por HTTPS (el sitio ya manda HSTS). En desarrollo (http://localhost) no.
    ...(isDev ? [] : ['upgrade-insecure-requests']),
    ...extra,
  ].join('; ');
}

/** `script-src` de la tienda pública. `allowEval=false` lo arma sin 'unsafe-eval' (ver sonda). */
function storefrontScriptSrc(allowEval = true) {
  return `'self'${allowEval ? " 'unsafe-eval'" : ''} 'unsafe-inline' ${SCRIPT_HOSTS.join(' ')}`;
}

/** Política de la tienda pública (headers estáticos de next.config.js). */
function storefrontCsp() {
  return buildCsp(storefrontScriptSrc());
}

/**
 * Sonda para la tienda pública: la MISMA `script-src` pero SIN 'unsafe-eval'.
 * Solo se manda en modo report-only (nunca bloquea): el navegador avisa a
 * /api/csp-report si algún script (Tawk, Pixel, Mercado Pago, Google…) llega a
 * usar eval. Si después de unos días no aparece ningún aviso con "eval" en
 * Upstash (csp:store), 'unsafe-eval' se puede sacar de storefrontCsp() sin
 * romper nada. Va sola (sin las demás directivas) para no repetir avisos de
 * cosas que la política real ya bloquea ni sumar ruido a la consola.
 */
function storefrontProbePolicy() {
  return `script-src ${storefrontScriptSrc(false)}`;
}

/**
 * Política estricta con nonce (la arma proxy.ts por request).
 * `script-src-attr 'none'` además prohíbe los manejadores inline (onclick="…"),
 * un vector clásico de XSS que React no usa.
 */
function strictCsp(nonce) {
  // En desarrollo, React/Next necesitan eval para el refresco en caliente.
  const dev = isDev ? " 'unsafe-eval'" : '';
  // El hash permite SOLO el script de arranque del tema (src/lib/themeInit.js),
  // que es inline y fijo, sin depender del nonce (sirve también en páginas estáticas).
  return buildCsp(`'self' 'nonce-${nonce}' '${THEME_INIT_HASH}' 'strict-dynamic'${dev}`, ["script-src-attr 'none'"]);
}

/** Alias histórico: el panel /admin fue la primera ruta con política estricta. */
const adminCsp = strictCsp;

/**
 * Rutas con datos personales, sesión o pago: un XSS acá es lo más grave
 * (roba sesión, comprobantes, datos de entrega). Se protegen con la política
 * estricta. El catálogo público queda con la política de la tienda para no
 * perder el caché estático/ISR (el nonce obliga a renderizar en cada pedido).
 */
const STRICT_ROUTES = [
  '/admin', '/auth', '/checkout', '/carrito', '/perfil', '/completar-perfil',
  '/mis-pedidos', '/wishlist', '/seguimiento', '/pedido-confirmado',
  '/subir-comprobante', '/pago',
];

function isStrictRoute(pathname) {
  return STRICT_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}

const TRUSTED_TYPES_DIRECTIVE = "require-trusted-types-for 'script'";

/**
 * Arma los headers CSP de una página (lo usa proxy.ts).
 *
 *  strictMode / ttMode: 'off' | 'report-only' | 'enforce'.
 *  storeProbe: true → en páginas públicas suma la sonda de 'unsafe-eval' (report-only).
 *   - report-only: el navegador NO bloquea; avisa a /api/csp-report.
 *   - enforce: se aplica de verdad.
 *
 * Devuelve:
 *  - requestPolicy: política con nonce que hay que poner en el header de la
 *    REQUEST (Next.js lee de ahí el nonce para sus scripts), o null.
 *  - headers: headers de la RESPUESTA.
 */
function buildCspHeaders({ strictRoute, nonce, strictMode, ttMode, storeProbe = false }) {
  const enforce = [];
  const report = [];
  let requestPolicy = null;

  if (strictRoute && strictMode !== 'off') {
    requestPolicy = strictCsp(nonce);
    (strictMode === 'enforce' ? enforce : report).push(requestPolicy);
  }
  if (ttMode === 'enforce') enforce.push(TRUSTED_TYPES_DIRECTIVE);
  else if (ttMode === 'report-only') report.push(TRUSTED_TYPES_DIRECTIVE);
  // Sonda de 'unsafe-eval' (solo páginas públicas: las estrictas ya no lo permiten).
  if (storeProbe && !strictRoute) report.push(storefrontProbePolicy());

  const headers = [];
  if (enforce.length) headers.push({ name: 'Content-Security-Policy', value: enforce.join('; ') });
  if (report.length) {
    headers.push({
      name: 'Content-Security-Policy-Report-Only',
      value: `${report.join('; ')}; report-uri /api/csp-report`,
    });
  }
  return { requestPolicy, headers };
}

module.exports = {
  storefrontCsp, storefrontProbePolicy, strictCsp, adminCsp,
  STRICT_ROUTES, isStrictRoute,
  TRUSTED_TYPES_DIRECTIVE, buildCspHeaders,
};