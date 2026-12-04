/**
 * Script de arranque del tema (claro/oscuro): se ejecuta ANTES de pintar para
 * que no haya parpadeo. Reemplaza el script que inyectaba next-themes, que no
 * llevaba nonce y la CSP estricta lo bloqueaba.
 *
 * Es un string FIJO: su hash SHA-256 va en la política estricta (csp.js), así
 * se permite este script exacto, en páginas estáticas o dinámicas, sin nonce.
 * Si se cambia una sola letra de THEME_INIT_SCRIPT hay que recalcular
 * THEME_INIT_HASH: el test src/__tests__/themeInit.test.ts avisa si no coinciden
 * e imprime el valor correcto.
 */
const THEME_STORAGE_KEY = "theme"; // misma clave que usaba next-themes: se conserva la elección de cada visitante

const THEME_INIT_SCRIPT =
  "(function(){try{var m=localStorage.getItem(\"theme\")===\"dark\"?\"dark\":\"light\";var d=document.documentElement;d.classList.remove(\"light\",\"dark\");d.classList.add(m);d.style.colorScheme=m;}catch(e){}})();";

const THEME_INIT_HASH = "sha256-lHYwTk095Ny6ZTyTLqIMZBTvp1X3ay/wDiz5hBGcUj0=";

module.exports = { THEME_STORAGE_KEY, THEME_INIT_SCRIPT, THEME_INIT_HASH };