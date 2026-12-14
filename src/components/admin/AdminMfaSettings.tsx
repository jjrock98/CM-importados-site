'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { ShieldCheck, ShieldOff, Loader2, Smartphone } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  listarDispositivosTotp, verificarCodigo, verificarConAlgunDispositivo, type DispositivoTotp,
} from '@/lib/mfaClient';

type Step = 'loading' | 'off' | 'enrolling' | 'on';

/**
 * Verificación en dos pasos (2FA/TOTP) para la cuenta admin, usando el
 * módulo MFA de Supabase Auth — nativo, sin costo extra ni servicio
 * externo. Compatible con Google Authenticator, Authy, 1Password, etc.
 *
 * El enforcement real (exigir el código para entrar a /admin) vive en
 * proxy.ts + admin/layout.tsx + verifyAdmin.ts. Este componente solo gestiona
 * el alta/baja de dispositivos:
 *  - Se pueden registrar VARIOS dispositivos (por ejemplo el teléfono y uno de
 *    respaldo): si se pierde el principal, el otro sigue sirviendo.
 *  - Quitar un dispositivo exige un código vigente: una sesión que quedó abierta
 *    en un navegador no alcanza para apagar el 2FA.
 */
export function AdminMfaSettings() {
  const supabase = createClient();

  const [step, setStep]         = useState<Step>('loading');
  const [devices, setDevices]   = useState<DispositivoTotp[]>([]);
  const [factorId, setFactorId] = useState<string | null>(null); // el que se está dando de alta
  const [qrCode, setQrCode]     = useState<string | null>(null);
  const [secret, setSecret]     = useState<string | null>(null);
  const [code, setCode]         = useState('');
  const [busy, setBusy]         = useState(false);
  // Dispositivo que se quiere quitar (para pedir el código antes de hacerlo)
  const [removeId, setRemoveId]     = useState<string | null>(null);
  const [removeCode, setRemoveCode] = useState('');

  const loadFactors = async () => {
    const { dispositivos, error } = await listarDispositivosTotp(supabase);
    if (error) { toast.error('No se pudo cargar el estado de 2FA.'); return; }
    setDevices(dispositivos);
    setStep(dispositivos.length > 0 ? 'on' : 'off');
  };

  useEffect(() => { loadFactors(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleEnroll = async () => {
    setBusy(true);
    // Si había un intento sin terminar (factor 'unverified' colgado de una
    // sesión anterior), Supabase no deja crear otro con el mismo nombre —
    // se limpia antes de pedir uno nuevo.
    const { data: existing } = await supabase.auth.mfa.listFactors();
    const stale = existing?.all.find(
      (f) => f.factor_type === 'totp' && f.status === 'unverified'
    );
    if (stale) await supabase.auth.mfa.unenroll({ factorId: stale.id });

    // Nombre único: Supabase no admite dos factores con el mismo nombre.
    const friendlyName = `Admin ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`;
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName });
    if (error || !data) {
      toast.error('No se pudo iniciar el alta de 2FA.');
      setBusy(false);
      return;
    }
    setFactorId(data.id);
    setQrCode(data.totp.qr_code);
    setSecret(data.totp.secret);
    setStep('enrolling');
    setBusy(false);
  };

  const cancelEnroll = () => {
    setQrCode(null); setSecret(null); setCode(''); setFactorId(null);
    setStep(devices.length > 0 ? 'on' : 'off');
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factorId || code.length !== 6) return;
    setBusy(true);
    const r = await verificarCodigo(supabase, factorId, code);
    if (!r.ok) {
      toast.error(r.motivo === 'desafio'
        ? 'Error al verificar. Probá de nuevo.'
        : 'Código incorrecto. Revisá la hora de tu teléfono y probá de nuevo.');
      setCode('');
      setBusy(false);
      return;
    }
    toast.success(devices.length > 0 ? 'Dispositivo agregado.' : '¡Verificación en dos pasos activada!');
    setCode(''); setQrCode(null); setSecret(null); setFactorId(null);
    await loadFactors();
    setBusy(false);
  };

  const startRemove = (id: string) => { setRemoveId(id); setRemoveCode(''); };
  const cancelRemove = () => { setRemoveId(null); setRemoveCode(''); };

  const handleRemove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!removeId || removeCode.length !== 6) return;
    setBusy(true);
    // Hace falta un código vigente de cualquiera de los dispositivos de la cuenta.
    const r = await verificarConAlgunDispositivo(supabase, devices, removeCode);
    if (!r.ok) {
      toast.error(r.motivo === 'desafio'
        ? 'Error al verificar. Probá de nuevo.'
        : 'Código incorrecto. No se quitó el dispositivo.');
      setRemoveCode('');
      setBusy(false);
      return;
    }
    const { error } = await supabase.auth.mfa.unenroll({ factorId: removeId });
    if (error) { toast.error('No se pudo quitar el dispositivo.'); setBusy(false); return; }
    toast.success(devices.length > 1 ? 'Dispositivo quitado.' : 'Verificación en dos pasos desactivada.');
    cancelRemove();
    await loadFactors();
    setBusy(false);
  };

  const esElUltimo = devices.length === 1;

  return (
    <div className="card p-6 space-y-4">
      <div className="flex items-center gap-2">
        {step === 'on'
          ? <ShieldCheck size={20} className="text-green-500" />
          : <ShieldOff size={20} className="text-muted" />}
        <h2 className="font-semibold text-lg">Verificación en dos pasos (2FA)</h2>
      </div>
      <p className="text-sm text-muted">
        Suma un código de 6 dígitos (Google Authenticator, Authy, 1Password, etc.)
        al iniciar sesión en el panel de admin, además de la contraseña.
      </p>

      {step === 'loading' && <Loader2 className="animate-spin text-muted" size={20} />}

      {step === 'off' && (
        <button onClick={handleEnroll} disabled={busy} className="btn-primary">
          {busy ? 'Generando…' : 'Activar verificación en dos pasos'}
        </button>
      )}

      {step === 'enrolling' && qrCode && (
        <form onSubmit={handleVerify} className="space-y-4">
          <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-surface-2 p-4">
            {/* ✅ FIX: data.totp.qr_code de Supabase es un data URI COMPLETO
                (ej: "data:image/svg+xml;utf-8,<svg>...</svg>"), no el
                markup SVG crudo. Con dangerouslySetInnerHTML se insertaba
                el string entero como HTML: el prefijo "data:image/svg+
                xml;utf-8," no es una etiqueta válida, así que el navegador
                lo mostraba como texto plano suelto arriba del QR, y solo
                el <svg>...</svg> que venía después se renderizaba bien
                (por eso se veía el texto roto seguido del QR correcto).
                Al ser un data URI ya armado, sirve directo como src de
                una <img> — sin parsear nada a mano y sin
                dangerouslySetInnerHTML. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qrCode}
              alt="Código QR para verificación en dos pasos"
              className="h-40 w-40"
            />
            <p className="text-xs text-muted text-center">
              Escaneá el código con tu app de autenticación. Si no podés escanear,
              ingresá esta clave manualmente:
            </p>
            {secret && (
              <code className="rounded bg-surface px-2 py-1 text-xs font-mono break-all">
                {secret}
              </code>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" htmlFor="mfa-alta-codigo">
              Código de 6 dígitos generado por la app
            </label>
            <input
              id="mfa-alta-codigo"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className="input-base text-center text-xl tracking-[0.4em] font-mono"
            />
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={busy || code.length !== 6} className="btn-primary">
              {busy ? 'Verificando…' : devices.length > 0 ? 'Confirmar y agregar' : 'Confirmar y activar'}
            </button>
            <button type="button" onClick={cancelEnroll} className="btn-secondary">
              Cancelar
            </button>
          </div>
        </form>
      )}

      {step === 'on' && (
        <div className="space-y-4">
          <p className="text-sm text-green-600 dark:text-green-400 font-medium">
            Activada — se va a pedir el código en cada inicio de sesión.
          </p>

          <ul className="space-y-2" aria-label="Dispositivos registrados">
            {devices.map((d, i) => (
              <li key={d.id} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
                <span className="flex items-center gap-2 text-sm">
                  <Smartphone size={16} className="text-muted" aria-hidden="true" />
                  Dispositivo {i + 1}
                </span>
                <button
                  type="button"
                  onClick={() => startRemove(d.id)}
                  disabled={busy}
                  className="btn-secondary text-sm"
                  aria-label={`Quitar dispositivo ${i + 1}`}
                >
                  Quitar
                </button>
              </li>
            ))}
          </ul>

          {removeId && (
            <form onSubmit={handleRemove} className="space-y-3 rounded-lg border border-border bg-surface-2 p-4">
              <p className="text-sm">
                {esElUltimo
                  ? 'Es tu único dispositivo: al quitarlo se desactiva la verificación en dos pasos de esta cuenta.'
                  : 'Para quitar este dispositivo, confirmá con un código vigente de tu app.'}
              </p>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="mfa-quitar-codigo">
                  Código de 6 dígitos
                </label>
                <input
                  id="mfa-quitar-codigo"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  autoFocus
                  value={removeCode}
                  onChange={(e) => setRemoveCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="input-base text-center text-xl tracking-[0.4em] font-mono"
                />
              </div>
              <div className="flex gap-2">
                <button type="submit" disabled={busy || removeCode.length !== 6} className="btn-primary">
                  {busy ? 'Verificando…' : 'Confirmar y quitar'}
                </button>
                <button type="button" onClick={cancelRemove} className="btn-secondary">
                  Cancelar
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2">
            <button type="button" onClick={handleEnroll} disabled={busy || removeId !== null} className="btn-secondary text-sm">
              {busy ? 'Generando…' : 'Agregar otro dispositivo'}
            </button>
            {devices.length === 1 && (
              <p className="text-xs text-muted">
                Recomendado: registrá un segundo dispositivo (otro teléfono, por ejemplo).
                Si perdés el único que tenés, sin respaldo no vas a poder entrar al panel
                hasta que quites el factor desde el panel de Supabase.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}