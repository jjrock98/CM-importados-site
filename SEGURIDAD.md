# Seguridad: qué hacer si algo se filtra

Guía corta para actuar rápido. Los nombres de los menús de cada proveedor pueden
cambiar un poco; lo importante es el orden y no olvidarse del paso 4.

## Regla general (sirve para cualquier clave)

1. **Generá la clave nueva** en el panel del proveedor (no borres todavía la vieja).
2. **Cargala en Vercel** → Project Settings → Environment Variables (Production, y
   Preview si la usás), reemplazando el valor.
3. **Volvé a desplegar** (Redeploy) para que el sitio use la nueva.
4. **Revocá la clave vieja** en el proveedor. Sin este paso, la filtrada sigue sirviendo.
5. **Probá** lo que depende de esa clave (ver tabla) y mirá los logs de Vercel.

Las variables que empiezan con `NEXT_PUBLIC_` **no son secretas**: viajan al
navegador por diseño (URL y clave anónima de Supabase, claves públicas, IDs).
Lo que protege los datos son las políticas de la base (RLS), no esas claves.

## Orden de prioridad si hay una filtración

| # | Variable (en Vercel) | Qué da acceso a | Dónde se rota | Después de rotar, probá |
|---|---|---|---|---|
| 1 | `SUPABASE_SERVICE_ROLE_KEY` | **Toda la base**, ignora RLS | Supabase → Project Settings → API | Login, un pedido de prueba, subir un comprobante |
| 2 | `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET` | Cobros y firma del webhook | Mercado Pago → Tus integraciones | Un pago de prueba (el secreto nuevo también va en el panel de Mercado Pago) |
| 3 | `GOOGLE_SERVICE_ACCOUNT_JSON` | Merchant Center | Google Cloud → cuenta de servicio → claves (borrá la filtrada) | El cron `sync-merchant` |
| 4 | `META_ACCESS_TOKEN`, `FACEBOOK_APP_SECRET`, `SUPABASE_META_WEBHOOK_SECRET` | Catálogo de Meta y webhooks | Meta for Developers / Commerce Manager. El secreto del webhook se cambia **en los dos lados**: Vercel y el webhook de Supabase | Editar un producto y ver que llegue al catálogo |
| 5 | `RESEND_API_KEY` | Enviar correos como tu tienda | Resend → API Keys | Un pedido de prueba (llega el email) |
| 6 | `CRON_SECRET`, `REVALIDATE_SECRET_TOKEN` | Ejecutar los crons y revalidar páginas | Las inventás vos (cadena larga y aleatoria). Actualizala también en cron-job.org si la usás ahí | Ejecutar un cron a mano |
| 7 | `UPSTASH_REDIS_REST_TOKEN` | Contadores de límite de uso y reportes de seguridad | Upstash → la base de datos → regenerar token | Que el login siga limitando intentos |
| 8 | `TURNSTILE_SECRET_KEY` | Validar el captcha | Cloudflare → Turnstile | Login, registro y contacto |
| 9 | `CLOUDMERSIVE_API_KEY` | Antivirus de comprobantes | Cloudmersive → API keys | Subir un comprobante |
| 10 | `TELEGRAM_BOT_TOKEN` | Mandar mensajes con tu bot | Telegram → @BotFather → revocar token | Un aviso de pedido nuevo |
| 11 | `VAPID_PRIVATE_KEY` (+ `VAPID_PUBLIC_KEY` y `NEXT_PUBLIC_VAPID_PUBLIC_KEY`) | Notificaciones push al panel | Se generan de nuevo (las tres juntas) | **Cada admin tiene que volver a activar las notificaciones**: las suscripciones viejas dejan de servir |
| 12 | `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` | Gasto de cuota de IA | Consola de cada servicio | Una descripción de producto con IA |

**Supabase y las sesiones:** rotar el *JWT secret* de Supabase cierra la sesión de
todos los usuarios y admins. Hacelo solo si la filtración lo justifica y avisá antes.

## Si se filtró la contraseña de un admin

1. Cambiá su contraseña y cerrá sus sesiones en todos los dispositivos.
2. Verificá que tenga el 2FA activado (y que `ADMIN_REQUIRE_MFA=true` esté en Vercel).
3. Revisá qué hizo: en Supabase, tabla `admin_audit_log` (quién cambió qué y cuándo).
4. **Revisá los datos de transferencia** (CBU, alias y titular) en el panel de
   configuración: es lo primero que alguien cambiaría para desviar pagos.
5. Revisá pedidos marcados como pagados o aprobados a mano en los últimos días.
6. Revisá en Supabase → Authentication que no haya admins que no reconozcas
   (tabla `profiles`, columna `rol`).

## Si se filtró algo de GitHub

- Un secreto subido al repositorio se considera comprometido **aunque lo borres
  después**: queda en el historial. Rotalo con la regla general.
- Activá en GitHub (Settings → Code security): alertas de Dependabot y
  secret scanning, y protegé la rama `main`.

## Dónde mirar si sospechás de algo

- **Vercel → Logs:** errores y pedidos raros en `/api/*`.
- **Sentry:** errores nuevos o picos.
- **Upstash:** intentos bloqueados y avisos de la política de seguridad (`csp:*`).
- **Supabase → Logs:** consultas inusuales y accesos de autenticación.
- **Resend → Logs:** correos enviados que no reconozcas.
- **PowerDMARC:** quién envía correo usando tu dominio.

## Reportes de vulnerabilidades

Si alguien te avisa de una falla, el contacto está en `/.well-known/security.txt`
(se configura con `SECURITY_CONTACT_EMAIL`).