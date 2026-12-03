import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { checkAdmin } from '@/lib/auth/verifyAdmin';
import { checkAdminStepUp } from '@/lib/auth/adminStepUp';
import { createAdminClient } from '@/lib/supabase/admin';
import { getClientIp } from '@/lib/clientIp';
import { sendAdminSecurityAlertEmail } from '@/lib/email';
import { sendAdminPushNotification } from '@/lib/webpush';
import {
  ALLOWED_TABLES, SITE_SETTING_SCHEMAS, STEP_UP_TABLES, TABLE_SCHEMAS, type SingleRowTable,
} from '@/lib/adminSettings';

const MAX_BODY_BYTES = 20_000;

// Páginas públicas que muestran cada tabla (ISR de 1 a 5 min): sin revalidar,
// un cambio hecho en el admin tardaba varios minutos en verse.
function revalidarPublico(table: string) {
  if (table === 'location_info') {
    revalidatePath('/ubicacion');
  } else if (table === 'contact_info') {
    revalidatePath('/contacto');
    revalidatePath('/ubicacion');
    revalidatePath('/', 'layout'); // el pie de página (dirección, teléfono, redes) está en todas las páginas
  } else if (table === 'site_settings') {
    revalidatePath('/', 'layout'); // nombre de la tienda: se usa en títulos de varias páginas
  }
}

type Cambios = Record<string, { antes: unknown; despues: unknown }>;

// PATCH /api/admin/settings?table=bank_info|contact_info|location_info|site_settings
export async function PATCH(req: NextRequest) {
  const table = req.nextUrl.searchParams.get('table');

  // 1) Quién es. Los datos bancarios exigen además código 2FA ingresado hace
  //    pocos minutos (ver lib/auth/adminStepUp.ts).
  const needsStepUp = !!table && STEP_UP_TABLES.includes(table);
  const auth = needsStepUp ? await checkAdminStepUp() : await checkAdmin();
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error, code: 'code' in auth ? auth.code : undefined },
      { status: auth.status },
    );
  }

  // 2) Qué tabla.
  if (!table || !(ALLOWED_TABLES as readonly string[]).includes(table)) {
    return NextResponse.json({ error: 'Tabla no permitida' }, { status: 400 });
  }

  // 3) Cuerpo acotado y válido.
  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Pedido demasiado grande' }, { status: 413 });
  }
  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Cuerpo inválido' }, { status: 400 });
  }

  const admin = createAdminClient();
  const ip    = getClientIp(req);
  const ahora = new Date().toISOString();

  // ── site_settings: clave → valor, solo claves de la lista cerrada ─────────
  if (table === 'site_settings') {
    const { clave, valor } = body as { clave?: unknown; valor?: unknown };
    const schema = typeof clave === 'string' ? SITE_SETTING_SCHEMAS[clave] : undefined;
    if (!schema || typeof clave !== 'string') {
      return NextResponse.json({ error: 'Configuración no permitida' }, { status: 400 });
    }
    const parsed = schema.safeParse(valor);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Valor inválido' }, { status: 400 });
    }

    const { data: prev } = await admin.from('site_settings').select('valor').eq('clave', clave).maybeSingle();
    if ((prev?.valor ?? null) === parsed.data) return NextResponse.json({ ok: true, sinCambios: true });

    await registrarAuditoria(admin, {
      admin_id: auth.user.id, admin_email: auth.user.email ?? null, ip,
      tabla: table, cambios: { [clave]: { antes: prev?.valor ?? null, despues: parsed.data } },
    });

    const { error } = await admin
      .from('site_settings')
      .update({ valor: parsed.data, updated_at: ahora })
      .eq('clave', clave);
    if (error) {
      console.error('[admin/settings] site_settings:', error.message);
      return NextResponse.json({ error: 'No se pudo guardar' }, { status: 500 });
    }
    revalidarPublico(table);
    return NextResponse.json({ ok: true });
  }

  // ── Tablas de una sola fila: solo los campos de la lista, ya validados ────
  const schema = TABLE_SCHEMAS[table as SingleRowTable];
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const campo = issue?.path?.[0] ? `${String(issue.path[0])}: ` : '';
    return NextResponse.json({ error: `${campo}${issue?.message ?? 'Datos inválidos'}` }, { status: 400 });
  }
  const nuevos = parsed.data as Record<string, unknown>;

  const { data: existing } = await admin.from(table).select('*').limit(1).single();
  if (!existing) return NextResponse.json({ error: 'Fila no encontrada' }, { status: 404 });

  const cambios: Cambios = {};
  for (const [campo, despues] of Object.entries(nuevos)) {
    if (despues === undefined) continue;
    const antes = (existing as Record<string, unknown>)[campo] ?? null;
    if (antes !== despues) cambios[campo] = { antes, despues };
  }
  if (Object.keys(cambios).length === 0) return NextResponse.json({ ok: true, sinCambios: true });

  // Auditoría ANTES de escribir. En datos bancarios es obligatoria: si no se
  // puede dejar registro, no se guarda el cambio.
  const auditOk = await registrarAuditoria(admin, {
    admin_id: auth.user.id, admin_email: auth.user.email ?? null, ip,
    tabla: table, cambios,
  });
  if (!auditOk && needsStepUp) {
    return NextResponse.json({ error: 'No se pudo registrar el cambio. No se guardó nada.' }, { status: 500 });
  }

  const update: Record<string, unknown> = { updated_at: ahora };
  for (const campo of Object.keys(cambios)) update[campo] = cambios[campo].despues;

  const { error } = await admin.from(table).update(update).eq('id', (existing as { id: string }).id);
  if (error) {
    console.error(`[admin/settings] ${table}:`, error.message);
    return NextResponse.json({ error: 'No se pudo guardar' }, { status: 500 });
  }

  revalidarPublico(table);

  if (needsStepUp) {
    // Aviso inmediato al admin por TODOS los canales, para enterarse al instante si
    // el cambio no lo hizo él. sendAdminPushNotification ya manda el push del
    // navegador Y el mensaje de Telegram (ver lib/webpush.ts), así que no se llama
    // a telegram.ts por separado. El email queda como respaldo con el detalle.
    const quien = auth.user.email ?? 'desconocido';
    sendAdminPushNotification({
      title: '🔐 Cambiaron los datos bancarios',
      body:  `Cuenta: ${quien}${ip ? ` · IP ${ip}` : ''}. Si no fuiste vos, cambiá tu contraseña ya.`,
      tag:   'seguridad-datos-bancarios',
    }).catch((e) => console.error('[admin/settings] alerta push/telegram:', e));
    sendAdminSecurityAlertEmail({
      tabla: table, campos: Object.keys(cambios), quien, ip,
    }).catch((e) => console.error('[admin/settings] alerta email:', e));
  }

  return NextResponse.json({ ok: true });
}

async function registrarAuditoria(
  admin: ReturnType<typeof createAdminClient>,
  row: { admin_id: string; admin_email: string | null; ip: string | null; tabla: string; cambios: Cambios },
): Promise<boolean> {
  const { error } = await admin.from('admin_audit_log').insert({
    admin_id: row.admin_id, admin_email: row.admin_email, ip: row.ip,
    tabla: row.tabla, accion: 'update', cambios: row.cambios,
  });
  if (error) console.error('[admin/settings] auditoría:', error.message);
  return !error;
}