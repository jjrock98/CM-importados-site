#!/usr/bin/env node
/**
 * Aplica a TUS archivos actuales los cambios de rendimiento (PageSpeed) sin
 * pisar tus textos. Se corre una vez, desde la carpeta del proyecto:
 *
 *     node aplicar-rendimiento.js
 *
 * - Es seguro correrlo más de una vez: lo que ya está aplicado se saltea.
 * - Antes de modificar cada archivo guarda una copia: <archivo>.bak-rendimiento
 * - Si un archivo no tiene la forma esperada, NO lo toca y te avisa.
 */
const fs = require('fs');
const path = require('path');

const raiz = process.cwd();
const ruta = (...p) => path.join(raiz, ...p);
let hayErrores = false;

function leer(rel) {
  const f = ruta(...rel.split('/'));
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
}
function guardar(rel, texto) {
  const f = ruta(...rel.split('/'));
  const bak = f + '.bak-rendimiento';
  if (!fs.existsSync(bak)) fs.copyFileSync(f, bak);
  fs.writeFileSync(f, texto, 'utf8');
}
const ok = (m) => console.log('  ✔ ' + m);
const ya = (m) => console.log('  • ' + m + ' (ya estaba aplicado)');
const fallo = (m) => { hayErrores = true; console.log('  ✘ ' + m); };

/** Aplica `fn(texto)` a un archivo. `fn` devuelve el texto nuevo, o null si no corresponde, o lanza Error. */
function archivo(rel, titulo, fn) {
  console.log('\n' + rel);
  const t = leer(rel);
  if (t === null) return fallo('no existe el archivo (¿estás en la carpeta del proyecto?)');
  try {
    const nuevo = fn(t);
    if (nuevo === null) return ya(titulo);
    guardar(rel, nuevo);
    ok(titulo);
  } catch (e) {
    fallo(titulo + ': ' + e.message + '. No se modificó este archivo.');
  }
}

/** Inserta un import después del último `import ...;` del archivo (cabecera). */
function agregarImport(t, linea) {
  if (t.includes(linea)) return t;
  const re = /^import[\s\S]*?;\s*$/gm;
  let m, ultimo = null;
  while ((m = re.exec(t)) !== null) { ultimo = m; if (m.index > 3000) break; }
  if (!ultimo) throw new Error('no encontré la zona de imports');
  const pos = ultimo.index + ultimo[0].length;
  return t.slice(0, pos) + '\n' + linea + t.slice(pos);
}

/** Cambia <Link ... href="X"> ... </Link> por <IntentLink> (precarga solo con intención). */
function aIntentLink(t, href) {
  const i = t.indexOf(`href="${href}"`);
  if (i === -1) throw new Error(`no encontré el enlace a ${href}`);
  const ab = t.lastIndexOf('<Link', i);
  if (ab === -1 || t.slice(ab, i).includes('</')) throw new Error(`no encontré la apertura del enlace a ${href}`);
  const cierre = t.indexOf('</Link>', i);
  if (cierre === -1) throw new Error(`no encontré el cierre del enlace a ${href}`);
  return t.slice(0, ab) + '<IntentLink' + t.slice(ab + 5, cierre) + '</IntentLink>' + t.slice(cierre + 7);
}

// ───────────────────────── 1) globals.css ─────────────────────────
const CSS_HERO = `
/* Entrada del hero SIN JavaScript. Antes el subtítulo y los botones iban dentro
   de <AnimateIn> (framer-motion): salen del servidor con opacity:0 y recién se
   ven cuando React termina de hidratar, así que el elemento más grande de la
   portada (el LCP) se pintaba a los ~7 s en un celular de gama media. Esta
   animación la corre el navegador desde el primer cuadro y no depende de JS. */
@keyframes hero-in {
  from { opacity: 0; transform: translateY(14px); }
  to   { opacity: 1; transform: none; }
}
.hero-in {
  animation: hero-in 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
  animation-delay: var(--hero-delay, 0s);
}
@media (prefers-reduced-motion: reduce) {
  .hero-in { animation: none; }
}
`;
archivo('src/app/globals.css', 'animación CSS del hero (.hero-in)', (t) => {
  if (t.includes('@keyframes hero-in')) return null;
  const ancla = /\.animate-fade-in\s*\{[^}]*\}/;
  const m = ancla.exec(t);
  if (m) return t.slice(0, m.index + m[0].length) + '\n' + CSS_HERO + t.slice(m.index + m[0].length);
  return t.replace(/\s*$/, '\n') + CSS_HERO;
});

// ───────────────────────── 2) página de inicio ─────────────────────────
archivo('src/app/page.tsx', 'hero sin AnimateIn + vitrina con IntentLink', (t) => {
  const INI = '<section className="relative overflow-hidden bg-brand-800 text-white">';
  const a = t.indexOf(INI);
  if (a === -1) throw new Error('no encontré el bloque del hero');
  const b = t.indexOf('</section>', a) + '</section>'.length;
  let hero = t.slice(a, b);
  const yaHecho = hero.includes('hero-in') && !/<AnimateIn[\s>]/.test(hero.replace(/\{\/\*[\s\S]*?\*\/\}/g, ''));
  if (yaHecho && t.includes('<IntentLink') && t.includes('const heroDelay')) return null;

  // Se trabaja solo fuera de los comentarios JSX {/* ... */}
  const partes = hero.split(/(\{\/\*[\s\S]*?\*\/\})/);
  let abre = 0, cierra = 0;
  for (let i = 0; i < partes.length; i += 2) {
    partes[i] = partes[i]
      .replace(/<AnimateIn((?:\s[^>]*?)?)>/g, (todo, props) => {
        abre++;
        const delay = /delay=\{([\d.]+)\}/.exec(props);
        const clase = /className="([^"]*)"/.exec(props);
        const retraso = delay ? Math.max(0, Math.round((parseFloat(delay[1]) - 0.04) * 100) / 100) : 0;
        const estilo = retraso > 0 ? ` style={heroDelay(${retraso})}` : '';
        return `<div className="hero-in${clase ? ' ' + clase[1] : ''}"${estilo}>`;
      })
      .replace(/<\/AnimateIn>/g, () => { cierra++; return '</div>'; });
  }
  if (abre !== cierra) throw new Error('las aperturas y cierres de AnimateIn del hero no coinciden');
  hero = partes.join('');

  // Vitrina: enlaces a productos dentro del hero → IntentLink
  const mLink = /<Link(\s+)href=\{`\/productos\/\$\{[^}]+\}`\}/.exec(hero);
  let usaIntent = hero.includes('<IntentLink');
  if (mLink) {
    const cierre = hero.indexOf('</Link>', mLink.index);
    if (cierre === -1) throw new Error('no encontré el cierre del enlace de la vitrina');
    hero = hero.slice(0, mLink.index) + '<IntentLink' + hero.slice(mLink.index + 5, cierre) + '</IntentLink>' + hero.slice(cierre + 7);
    usaIntent = true;
  }
  let nuevo = t.slice(0, a) + hero + t.slice(b);

  if (!nuevo.includes('const heroDelay')) {
    const i = nuevo.indexOf('export default');
    if (i === -1) throw new Error('no encontré "export default"');
    nuevo = nuevo.slice(0, i) +
      "/** Retraso de la entrada CSS del hero (ver .hero-in en globals.css). */\n" +
      "const heroDelay = (segundos: number) => ({ '--hero-delay': `${segundos}s` }) as CSSProperties;\n\n" + nuevo.slice(i);
  }
  if (/heroDelay\(/.test(nuevo)) nuevo = agregarImport(nuevo, "import type { CSSProperties } from 'react';");
  if (usaIntent) nuevo = agregarImport(nuevo, "import { IntentLink } from '@/components/common/IntentLink';");
  return nuevo;
});

// ───────────────────────── 3) encabezado ─────────────────────────
archivo('src/components/layout/Navbar.tsx', 'Carrito y Mi Cuenta con IntentLink', (t) => {
  if (t.includes('<IntentLink')) return null;
  let nuevo = aIntentLink(t, '/carrito');
  nuevo = aIntentLink(nuevo, '/auth/login');
  return agregarImport(nuevo, "import { IntentLink } from '@/components/common/IntentLink';");
});

// ───────────────────────── 4) pie: contraste ─────────────────────────
archivo('src/components/layout/Footer.tsx', 'contraste del texto "Un emprendimiento de…"', (t) => {
  if (!t.includes('<p className="opacity-70">')) return null;
  return t.split('<p className="opacity-70">').join('<p>');
});

// ───────────────────────── 5) página de ubicación ─────────────────────────
archivo('src/app/ubicacion/page.tsx', 'mapa sin AnimateIn ni lazy, preconnect y videos diferidos', (t) => {
  let n = t;
  let cambios = 0;
  // preconnect
  if (!n.includes("preconnect('https://www.google.com')")) {
    n = agregarImport(n, "import { preconnect, prefetchDNS } from 'react-dom';");
    const m = /export default async function UbicacionPage\(\)\s*\{\n/.exec(n);
    if (!m) throw new Error('no encontré la función UbicacionPage');
    const pos = m.index + m[0].length;
    n = n.slice(0, pos) +
      "  // El mapa es contenido principal de esta página: se abre la conexión a Google\n" +
      "  // desde el <head>, antes de que el navegador llegue al <iframe>.\n" +
      "  preconnect('https://www.google.com');\n  prefetchDNS('https://maps.gstatic.com');\n\n" + n.slice(pos);
    cambios++;
  }
  // bloque del mapa
  const ini = n.indexOf('{info?.mapa_iframe_url && (');
  if (ini === -1) throw new Error('no encontré el bloque del mapa');
  let fin = n.indexOf('{/* Videos */}', ini);
  if (fin === -1) fin = n.length;
  let mapa = n.slice(ini, fin);
  if (/<AnimateIn>/.test(mapa) || /loading="lazy"/.test(mapa)) {
    mapa = mapa.replace(/<AnimateIn>\s*/, '').replace(/\s*<\/AnimateIn>/, '').replace(/\s+loading="lazy"/, '');
    n = n.slice(0, ini) + mapa + n.slice(fin);
    cambios++;
  }
  // videos de YouTube con carga perezosa
  n = n.replace(/(\s+)(src=\{getYouTubeEmbedUrl\(info\.video[12]_url\)\})(?!\s+loading="lazy")/g, (todo, esp, src) => { cambios++; return `${esp}${src}${esp}loading="lazy"`; });
  return cambios ? n : null;
});

console.log(hayErrores
  ? '\n⚠ Terminó con avisos: revisá los archivos marcados con ✘ (no se modificaron).'
  : '\n✔ Listo. Ahora corré:  npm run build');