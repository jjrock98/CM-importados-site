'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import ReactCrop, { centerCrop, makeAspectCrop, type PercentCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import { Crop as CropIcon, Hand, Maximize, RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react';
import toast from 'react-hot-toast';

/**
 * Editor de imágenes del panel de admin: ver en grande (con zoom), recortar
 * (libre o con proporción fija) y rotar.
 *
 * Visor: la imagen arranca AJUSTADA a la pantalla (se ve entera, sea vertical u
 * horizontal, chica o de 12 megapíxeles). Desde ahí se acerca con la rueda del
 * mouse (hacia donde apunta el cursor), con los botones +/− o con el control
 * deslizante, hasta ver el detalle real de los píxeles. Con la herramienta
 * "Mover" se arrastra la imagen para desplazarse; con "Recortar" se arrastra
 * para marcar la zona a conservar. El recorte se guarda en porcentajes, así que
 * no depende del zoom con el que se haya marcado.
 *
 * Se usa en dos situaciones:
 *  - mode="new":      el admin acaba de elegir un archivo de su galería, todavía
 *                     NO se subió. Puede subirlo tal cual, o recortarlo/rotarlo.
 *  - mode="existing": la imagen ya está subida al producto. "Guardar" genera una
 *                     imagen nueva que la reemplaza (el que lo usa se encarga de
 *                     borrar la vieja del storage).
 *
 * El resultado siempre sale como JPEG (calidad 0.8), con un máximo de 1600 px de
 * lado: pesa mucho menos que una foto de celular (típicamente 200-300 KB) y
 * alcanza de sobra para el catálogo y el zoom.
 */

const MIN_ZOOM = 100; // 100 = imagen ajustada a la pantalla (se ve entera)
const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.8; // ~25-30% menos peso que 0.88, sin diferencia visible en fotos de producto

type Tool = 'crop' | 'move';
type AspectKey = 'libre' | '1:1' | '4:5' | '3:4';
const ASPECTS: { key: AspectKey; label: string; value: number | undefined }[] = [
  { key: 'libre', label: 'Libre', value: undefined },
  { key: '1:1',   label: '1:1',   value: 1 },
  { key: '4:5',   label: '4:5',   value: 4 / 5 },
  { key: '3:4',   label: '3:4',   value: 3 / 4 },
];

interface Props {
  /** Archivo recién elegido, o URL de una imagen ya subida. */
  source: Blob | string;
  mode: 'new' | 'existing';
  /** Nombre del archivo, solo para mostrar. */
  title?: string;
  onCancel: () => void;
  /**
   * `null` = el admin eligió subir el archivo original sin tocarlo (solo mode="new").
   * `Blob` = imagen editada (recortada y/o rotada), lista para subir.
   */
  onConfirm: (result: Blob | null) => void;
  /** Deshabilita los botones mientras el padre está subiendo. */
  busy?: boolean;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo leer la imagen'));
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('No se pudo generar la imagen'))),
      'image/jpeg',
      JPEG_QUALITY,
    );
  });
}

export function ImageEditorModal({ source, mode, title, onCancel, onConfirm, busy = false }: Props) {
  // URL "de trabajo" (object URL) sobre la que se muestra y recorta. Cambia al rotar.
  const [workUrl, setWorkUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [rotated, setRotated] = useState(false);
  const [zoom, setZoom] = useState(MIN_ZOOM);     // 100 = ajustada a la pantalla
  const [tool, setTool] = useState<Tool>('crop');
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [aspect, setAspect] = useState<AspectKey>('libre');
  const [crop, setCrop] = useState<PercentCrop | undefined>(undefined);
  const [working, setWorking] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const viewerRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef(MIN_ZOOM);
  const maxZoomRef = useRef(400);
  const anchorRef = useRef<{ fx: number; fy: number; ox: number; oy: number } | null>(null);
  const panRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  // Todas las object URLs creadas, para liberarlas al cerrar.
  const createdUrls = useRef<string[]>([]);
  const track = useCallback((blob: Blob) => {
    const u = URL.createObjectURL(blob);
    createdUrls.current.push(u);
    return u;
  }, []);

  // Carga inicial: si es una URL remota se baja como blob (así el canvas no
  // queda "contaminado" por CORS y se puede recortar sin errores).
  useEffect(() => {
    let cancelled = false;
    const urls = createdUrls.current;
    (async () => {
      try {
        let blob: Blob;
        if (typeof source === 'string') {
          const res = await fetch(source, { mode: 'cors', cache: 'no-store' });
          if (!res.ok) throw new Error('fetch');
          blob = await res.blob();
        } else {
          blob = source;
        }
        if (!cancelled) setWorkUrl(track(blob));
      } catch {
        if (!cancelled) setLoadError(true);
      }
    })();
    return () => {
      cancelled = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.length = 0;
    };
  }, [source, track]);

  // Tamaño del visor (sin el padding de 8 px por lado).
  useEffect(() => {
    const el = viewerRef.current;
    if (!el) return;
    const measure = () => setViewport({ w: Math.max(0, el.clientWidth - 16), h: Math.max(0, el.clientHeight - 16) });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Ancho al que la imagen entra ENTERA en el visor, sin pasarse ni de ancho ni de alto.
  const fitW = natural && viewport.w > 0 && viewport.h > 0
    ? Math.min(viewport.w, viewport.h * (natural.w / natural.h))
    : 0;
  const displayW = fitW > 0 ? fitW * (zoom / 100) : undefined;
  // El zoom máximo llega al tamaño real de los píxeles (hasta 1000 %).
  const realZoom = natural && fitW > 0 ? (natural.w / fitW) * 100 : 400;
  const maxZoom = Math.min(1000, Math.max(300, Math.ceil(realZoom / 50) * 50));
  useEffect(() => { maxZoomRef.current = maxZoom; }, [maxZoom]);

  /** Cambia el zoom manteniendo fijo el punto que se está mirando (el centro, o el cursor). */
  const zoomTo = useCallback((next: number, anchor?: { ox: number; oy: number }) => {
    const el = viewerRef.current;
    const clamped = Math.round(Math.min(maxZoomRef.current, Math.max(MIN_ZOOM, next)));
    if (clamped === zoomRef.current) return;
    if (el && el.scrollWidth > 0 && el.scrollHeight > 0) {
      const ox = anchor?.ox ?? el.clientWidth / 2;
      const oy = anchor?.oy ?? el.clientHeight / 2;
      anchorRef.current = {
        fx: (el.scrollLeft + ox) / el.scrollWidth,
        fy: (el.scrollTop + oy) / el.scrollHeight,
        ox, oy,
      };
    }
    zoomRef.current = clamped;
    setZoom(clamped);
  }, []);

  // Después de que cambia el tamaño, se reubica el scroll para no perder el punto de vista.
  useLayoutEffect(() => {
    const a = anchorRef.current;
    const el = viewerRef.current;
    if (a && el) {
      el.scrollLeft = a.fx * el.scrollWidth - a.ox;
      el.scrollTop = a.fy * el.scrollHeight - a.oy;
    }
    anchorRef.current = null;
  }, [zoom]);

  // Rueda del mouse = zoom hacia el cursor. Se registra a mano (no passive) para
  // poder frenar el scroll de la página mientras se acerca.
  useEffect(() => {
    const el = viewerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; // Firefox manda "líneas"
      zoomTo(zoomRef.current * Math.exp(-dy * 0.0015), { ox: e.clientX - rect.left, oy: e.clientY - rect.top });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomTo]);

  // Atajos: + acerca, − aleja, 0 ajusta a la pantalla.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (e.key === '+' || e.key === '=') zoomTo(zoomRef.current * 1.25);
      else if (e.key === '-') zoomTo(zoomRef.current / 1.25);
      else if (e.key === '0') zoomTo(MIN_ZOOM);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomTo]);

  // Herramienta "Mover": arrastrar la imagen para desplazarse (con el dedo, el
  // navegador ya desplaza solo, por eso se ignoran los toques).
  const onPanDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = viewerRef.current;
    if (tool !== 'move' || !el || e.pointerType === 'touch') return;
    panRef.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
    el.setPointerCapture(e.pointerId);
  };
  const onPanMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = viewerRef.current;
    const p = panRef.current;
    if (!el || !p) return;
    el.scrollLeft = p.left - (e.clientX - p.x);
    el.scrollTop = p.top - (e.clientY - p.y);
  };
  const onPanUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panRef.current) return;
    panRef.current = null;
    viewerRef.current?.releasePointerCapture(e.pointerId);
  };

  const hasCrop = !!crop && crop.width > 0.5 && crop.height > 0.5;
  const hasChanges = hasCrop || rotated;
  // En una imagen ya subida se puede guardar aunque no se haya recortado nada:
  // sirve para "optimizar" (reducir peso) una foto pesada sin tocar el encuadre.
  const canConfirm = hasChanges || mode === 'existing';

  const selectAspect = (key: AspectKey) => {
    setAspect(key);
    const img = imgRef.current;
    if (!img) return;
    const value = ASPECTS.find((a) => a.key === key)?.value;
    if (value === undefined) {
      // Libre: no se toca la selección actual; si no había, se arranca con el 90%.
      if (!crop) setCrop({ unit: '%', x: 5, y: 5, width: 90, height: 90 });
      return;
    }
    setCrop(
      centerCrop(
        makeAspectCrop({ unit: '%', width: 90 }, value, img.width, img.height),
        img.width,
        img.height,
      ),
    );
  };

  const rotate = async () => {
    if (!workUrl || working) return;
    setWorking(true);
    try {
      const img = await loadImage(workUrl);
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalHeight;
      canvas.height = img.naturalWidth;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      const blob = await canvasToBlob(canvas);
      setWorkUrl(track(blob));
      setRotated(true);
      setCrop(undefined); // la selección anterior ya no corresponde a la imagen girada
      zoomRef.current = MIN_ZOOM;
      setZoom(MIN_ZOOM);
    } catch {
      toast.error('No se pudo rotar la imagen');
    } finally {
      setWorking(false);
    }
  };

  const confirm = async () => {
    const img = imgRef.current;
    if (!img || !canConfirm || working) return;
    setWorking(true);
    try {
      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      // Sin recorte (solo se rotó): se toma la imagen completa.
      const c = hasCrop ? crop! : { x: 0, y: 0, width: 100, height: 100 };
      const sx = (c.x / 100) * nw;
      const sy = (c.y / 100) * nh;
      const sw = (c.width / 100) * nw;
      const sh = (c.height / 100) * nh;
      const scale = Math.min(1, MAX_SIDE / Math.max(sw, sh));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(sw * scale));
      canvas.height = Math.max(1, Math.round(sh * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      // Fondo blanco: si la imagen tiene transparencia (PNG) no queda negra en el JPEG.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = 'high'; // mejor calidad al reducir
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      onConfirm(await canvasToBlob(canvas));
    } catch {
      toast.error('No se pudo generar la imagen editada');
    } finally {
      setWorking(false);
    }
  };

  const disabled = busy || working;

  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Editor de imagen"
    >
      <div className="flex max-h-[96vh] w-full max-w-4xl flex-col rounded-2xl bg-surface shadow-2xl">
        {/* Encabezado */}
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">
              {mode === 'new' ? 'Nueva imagen' : 'Editar imagen'}
            </h3>
            {title && <p className="truncate text-[11px] text-muted">{title}</p>}
          </div>
          <button type="button" onClick={onCancel} disabled={disabled} className="btn-ghost p-1.5" aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        {/* Visor: la imagen se ve entera; rueda del mouse = zoom; recorte encima */}
        <div
          ref={viewerRef}
          onPointerDown={onPanDown}
          onPointerMove={onPanMove}
          onPointerUp={onPanUp}
          onPointerCancel={onPanUp}
          className={`h-[58vh] min-h-50 shrink overflow-auto bg-black/40 p-2 scrollbar-gutter-stable ${
            tool === 'move' ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          {loadError && (
            <p className="p-6 text-center text-sm text-red-500">
              No se pudo cargar la imagen. Probá de nuevo o subí otra.
            </p>
          )}
          {!workUrl && !loadError && (
            <p className="p-6 text-center text-sm text-muted">Cargando imagen…</p>
          )}
          {workUrl && (
            // m-auto en un contenedor flex: centrada cuando entra, y con scroll cuando se agranda.
            <div className="flex min-h-full min-w-full">
              <div style={{ width: displayW ? `${displayW}px` : '100%' }} className="m-auto shrink-0">
                <ReactCrop
                  crop={crop}
                  onChange={(_, percent) => setCrop(percent)}
                  aspect={ASPECTS.find((a) => a.key === aspect)?.value}
                  disabled={tool === 'move'}
                  keepSelection
                  style={{ width: '100%' }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    ref={imgRef}
                    src={workUrl}
                    alt="Imagen a editar"
                    onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
                    style={{ width: '100%', height: 'auto', display: 'block' }}
                    draggable={false}
                  />
                </ReactCrop>
              </div>
            </div>
          )}
        </div>

        {/* Controles */}
        <div className="space-y-3 border-t border-border px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="flex min-w-55 flex-1 items-center gap-2">
              <button type="button" onClick={() => zoomTo(zoom / 1.25)} disabled={zoom <= MIN_ZOOM || !workUrl}
                className="rounded-lg border border-border p-1.5 hover:bg-surface-2 disabled:opacity-40" aria-label="Alejar" title="Alejar (tecla −)">
                <ZoomOut size={14} />
              </button>
              <input
                type="range"
                min={MIN_ZOOM}
                max={maxZoom}
                step={5}
                value={zoom}
                onChange={(e) => zoomTo(Number(e.target.value))}
                className="w-full accent-brand-500"
                aria-label="Zoom"
              />
              <button type="button" onClick={() => zoomTo(zoom * 1.25)} disabled={zoom >= maxZoom || !workUrl}
                className="rounded-lg border border-border p-1.5 hover:bg-surface-2 disabled:opacity-40" aria-label="Acercar" title="Acercar (tecla +)">
                <ZoomIn size={14} />
              </button>
              <span className="w-11 shrink-0 text-right text-[11px] text-muted">{zoom}%</span>
              <button type="button" onClick={() => zoomTo(MIN_ZOOM)} disabled={zoom === MIN_ZOOM || !workUrl}
                className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs hover:bg-surface-2 disabled:opacity-40" title="Ver la imagen entera (tecla 0)">
                <Maximize size={13} /> Ajustar
              </button>
            </div>

            {/* Herramienta: marcar el recorte o desplazarse con la imagen agrandada */}
            <div className="flex items-center gap-1" role="group" aria-label="Herramienta">
              {([['crop', 'Recortar', CropIcon], ['move', 'Mover', Hand]] as const).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTool(key)}
                  disabled={!workUrl}
                  aria-pressed={tool === key}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                    tool === key ? 'border-brand-500 bg-brand-500/15 text-brand-600' : 'border-border hover:bg-surface-2'
                  }`}
                >
                  <Icon size={13} /> {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-muted">Recorte:</span>
            {ASPECTS.map((a) => (
              <button
                key={a.key}
                type="button"
                disabled={disabled || !workUrl}
                onClick={() => selectAspect(a.key)}
                className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                  aspect === a.key ? 'border-brand-500 bg-brand-500/15 text-brand-600' : 'border-border hover:bg-surface-2'
                }`}
              >
                {a.label}
              </button>
            ))}
            <button
              type="button"
              disabled={disabled || !workUrl}
              onClick={rotate}
              className="ml-auto flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs hover:bg-surface-2"
            >
              <RotateCw size={13} /> Rotar
            </button>
            {hasCrop && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => setCrop(undefined)}
                className="rounded-lg border border-border px-2.5 py-1 text-xs hover:bg-surface-2"
              >
                Quitar selección
              </button>
            )}
          </div>
          <p className="text-[11px] text-muted">
            Rueda del mouse: acercar o alejar. <strong>Recortar</strong>: arrastrá sobre la imagen para marcar la zona a conservar.{' '}
            <strong>Mover</strong>: arrastrá la imagen agrandada para desplazarte.
          </p>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button type="button" onClick={onCancel} disabled={disabled} className="btn-secondary">
              {mode === 'new' ? 'Omitir esta foto' : 'Cancelar'}
            </button>
            {mode === 'new' && (
              <button type="button" onClick={() => onConfirm(null)} disabled={disabled || !workUrl} className="btn-secondary">
                Subir sin editar
              </button>
            )}
            <button type="button" onClick={confirm} disabled={disabled || !canConfirm || !workUrl} className="btn-primary">
              {busy || working
                ? 'Procesando…'
                : mode === 'new'
                  ? 'Recortar y subir'
                  : hasChanges ? 'Guardar cambios' : 'Optimizar sin recortar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}