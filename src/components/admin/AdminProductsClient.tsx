'use client';
import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Plus, Pencil, Trash2, X, Upload, Package, Search, Video, Copy, TrendingDown, FileDown } from 'lucide-react';
import { ProductVariantsManager } from './ProductVariantsManager';
import { ImageEditorModal } from './ImageEditorModal';
import { createClient } from '@/lib/supabase/client';
import { slugify, formatPrice } from '@/utils';
import { CATEGORIAS, categoriaLabel } from '@/lib/categorias';
import type { Product, PriceTier } from '@/types';
import { reducirImagen } from '@/lib/imageCompress';
import toast from 'react-hot-toast';

interface ContenidoIA {
  nombre: string;
  descripcion_corta: string;
  descripcion: string;
}

const EMPTY: Omit<Product, 'id' | 'created_at' | 'updated_at'> = {
  nombre: '', slug: '', descripcion: '', descripcion_corta: '',
  imagenes: [], videos: [], stock_unidades: 0,
  // Media docena queda opcional (null): hay productos que solo se venden
  // por docena completa o por curva/pack surtido.
  precio_media_docena: null, precio_docena: 0,
  venta_minorista: false, venta_mayorista: true, precio_unitario: null as null | number,
  stock_minorista_min: 1, stock_minorista_max: 12,
  colores: [], talles: [], categoria: 'otro', activo: true, destacado: false,
  precio_tiers: [],
};

export function AdminProductsClient({ initialProducts, initialLowStockFilter }: { initialProducts: Product[]; initialLowStockFilter?: boolean }) {
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [editing, setEditing]   = useState<Partial<Product> | null>(null);
  const [isNew, setIsNew]       = useState(false);
  const [saving, setSaving]     = useState(false);
  const [search, setSearch]     = useState('');
  // ── Editor de imágenes (ver / recortar / rotar) ───────────────────────
  // Imagen ya subida que se está editando (se abre al tocar una miniatura).
  const [editorTarget, setEditorTarget] = useState<{ url: string } | null>(null);
  // Cola de archivos recién elegidos: se muestran de a uno en el editor,
  // ANTES de subirlos (para recortarlos o subirlos tal cual).
  const [newQueue, setNewQueue] = useState<File[]>([]);
  const [editorBusy, setEditorBusy] = useState(false);
  // Limpieza del storage: imágenes reemplazadas o quitadas con la X (se borran
  // recién cuando el producto se guarda) e imágenes subidas en esta sesión de
  // edición (se borran si se cancela o si quedaron fuera del producto).
  const staleUrlsRef = useRef<string[]>([]);
  const sessionUploadedRef = useRef<string[]>([]);
  const queueUploadedCount = useRef(0);
  const [generandoIA, setGenerandoIA] = useState(false);
  // Historial de versiones generadas por IA para el producto que se está
  // editando: permite "Generar otra versión" cuando la actual no convence,
  // y volver atrás a una anterior sin tener que regenerarla (no gasta
  // cuota). Se reinicia al abrir/cerrar el modal de edición.
  const [historialIA, setHistorialIA] = useState<ContenidoIA[]>([]);
  const [historialIAIndex, setHistorialIAIndex] = useState<number>(-1);
  // Índice de la imagen que se está arrastrando en el modal de edición
  // (drag & drop nativo del navegador, sin librerías externas).
  const [draggedImgIndex, setDraggedImgIndex] = useState<number | null>(null);
  // Arrastre de archivos desde la computadora (distinto del reordenamiento de miniaturas).
  const [filesOver, setFilesOver] = useState(false);
  const dragDepth = useRef(0);
  const [dragOverImgIndex, setDragOverImgIndex] = useState<number | null>(null);
  const supabase = createClient();

  // ✅ FIX: el widget "Stock bajo" del dashboard linkea acá con
  // ?filter=lowstock pero nunca se leía — quedaba muerto. Mismo umbral
  // que usa el dashboard para contar (< 12 unidades).
  const [soloStockBajo, setSoloStockBajo] = useState(!!initialLowStockFilter);

  const filtered = products
    .filter((p) => p.nombre.toLowerCase().includes(search.toLowerCase()))
    .filter((p) => !soloStockBajo || p.stock_unidades < 12);

  const openNew = () => { setEditing({ ...EMPTY }); setIsNew(true); setHistorialIA([]); setHistorialIAIndex(-1); };
  const openEdit = (p: Product) => { setEditing({ ...p }); setIsNew(false); setHistorialIA([]); setHistorialIAIndex(-1); };

  /**
   * Duplica un producto como su versión del otro canal (mayorista ↔ minorista)
   * — copia nombre, descripción, imágenes, colores/talles y variantes con su
   * stock, generando un slug nuevo. El admin solo tiene que ajustar precios
   * y, si quiere, el stock de las variantes copiadas (quedan editables).
   */
  const duplicateAsChannel = async (p: Product) => {
    const toMayorista = p.venta_mayorista && !p.venta_minorista; // origen es mayorista → duplicar a minorista
    const sufijo = toMayorista ? ' — Individual' : ' — Docena Surtida';
    const nombreNuevo = p.nombre.replace(/ — (Individual|Docena Surtida)$/, '') + sufijo;
    const slugNuevo = `${slugify(nombreNuevo)}-${Date.now().toString(36)}`;

    try {
      // 1. Crear el producto nuevo
      const res = await fetch('/api/admin/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: nombreNuevo,
          slug: slugNuevo,
          descripcion: p.descripcion,
          descripcion_corta: p.descripcion_corta,
          imagenes: p.imagenes,
          videos: p.videos,
          colores: p.colores,
          talles: p.talles,
          categoria: p.categoria,
          stock_unidades: 0,
          precio_media_docena: p.precio_media_docena,
          precio_docena: p.precio_docena,
          precio_tiers: p.precio_tiers,
          precio_unitario: p.precio_unitario,
          stock_minorista_min: p.stock_minorista_min,
          stock_minorista_max: p.stock_minorista_max,
          venta_mayorista: !toMayorista ? true : false,
          venta_minorista: toMayorista ? true : false,
          activo: false, // arranca inactivo para que lo revises antes de publicar
          destacado: false,
        }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error ?? 'Error al duplicar'); return; }
      const nuevoId = json.data.id as string;

      // 2. Copiar variantes (talla/color) con el mismo stock, ahora independientes
      const variantsRes = await fetch(`/api/admin/products/${p.id}/variants`);
      const variantsJson = await variantsRes.json();
      const variantesOrigen = (variantsJson.data ?? []) as { talla: string; color: string; stock_unidades: number }[];

      for (const v of variantesOrigen) {
        await fetch(`/api/admin/products/${nuevoId}/variants`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ talla: v.talla, color: v.color, stock_unidades: v.stock_unidades }),
        });
      }

      toast.success(
        variantesOrigen.length > 0
          ? `Producto duplicado con ${variantesOrigen.length} variantes copiadas — quedó inactivo, revisalo antes de publicar`
          : 'Producto duplicado — quedó inactivo, revisalo antes de publicar'
      );
      setProducts((prev) => [json.data as Product, ...prev]);
    } catch {
      toast.error('Error al duplicar el producto');
    }
  };

  /**
   * Genera texto de surtido para "Descripción corta".
   * — Productos minorista (venta_minorista=true): lee la tabla de variantes
   *   real (talla/color/stock) y agrupa talles por color, porque ahí cada
   *   combinación tiene su propio stock independiente.
   * — Productos mayorista (por docena/curva): NO usan esa tabla de
   *   variantes — talles y colores son los campos simples del formulario
   *   ("guía orientativa" de lo que trae la docena/curva, sin stock por
   *   combinación). Antes el botón solo miraba la tabla de variantes y
   *   tiraba error acá aunque el producto sí tuviera talles/colores
   *   cargados. Ahora, si es mayorista, arma el texto desde esos campos.
   */
  const generarDescripcionSurtido = async () => {
    if (!editing?.id) { toast.error('Guardá el producto primero'); return; }

    if (!editing.venta_minorista) {
      const colores = editing.colores ?? [];
      const talles  = editing.talles ?? [];
      if (colores.length === 0 && talles.length === 0) {
        toast.error('Cargá colores y/o talles para poder generar la descripción');
        return;
      }
      const partes: string[] = [];
      if (colores.length) partes.push(`colores ${colores.join(', ')}`);
      if (talles.length)  partes.push(`talles ${talles.join(', ')}`);
      const texto = 'Incluye ' + partes.join(' y ') + '.';
      setEditing((prev) => ({ ...prev, descripcion_corta: texto }));
      toast.success('Descripción generada desde colores/talles cargados');
      return;
    }

    const res  = await fetch(`/api/admin/products/${editing.id}/variants`);
    const json = await res.json();
    const variantes = (json.data ?? []) as { talla: string; color: string; stock_unidades: number }[];
    const activas = variantes.filter((v) => v.stock_unidades > 0);

    if (activas.length === 0) {
      toast.error('Este producto no tiene variantes con stock cargadas');
      return;
    }

    // Agrupar por color, listando los talles disponibles de cada uno
    const porColor = new Map<string, string[]>();
    for (const v of activas) {
      const talles = porColor.get(v.color) ?? [];
      talles.push(v.talla);
      porColor.set(v.color, talles);
    }
    const texto = 'Incluye: ' + [...porColor.entries()]
      .map(([color, talles]) => `${color} (${talles.join(', ')})`)
      .join(' · ');

    setEditing((prev) => ({ ...prev, descripcion_corta: texto }));
    toast.success('Descripción generada desde el stock real');
  };

  /**
   * Manda las fotos ya subidas del producto + los datos cargados (categoría,
   * colores, talles) a la cadena de proveedores de IA (Gemini → Groq →
   * OpenRouter) para que complete nombre, descripción corta y descripción
   * completa. El slug se recalcula localmente a partir del nombre generado,
   * igual que en carga manual.
   *
   * Si ya hay versiones generadas antes para este producto (historialIA),
   * se mandan como "anteriores" para que el backend le pida al modelo algo
   * distinto en vez de repetir lo mismo — así el botón "Generar otra
   * versión" da variedad real y no una copia con otras palabras.
   */
  const generarConIA = async () => {
    if (!editing?.imagenes?.length) {
      toast.error('Subí al menos una imagen antes de generar con IA');
      return;
    }
    setGenerandoIA(true);
    try {
      const res = await fetch('/api/admin/generar-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imagenes: editing.imagenes,
          categoria: editing.categoria,
          colores: editing.colores,
          talles: editing.talles,
          ventaMinorista: editing.venta_minorista,
          ventaMayorista: editing.venta_mayorista,
          anteriores: historialIA,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json?.error || 'No se pudo generar el contenido con IA');
        return;
      }
      const nueva: ContenidoIA = {
        nombre: json.nombre || '',
        descripcion_corta: json.descripcion_corta || '',
        descripcion: json.descripcion || '',
      };
      setEditing((prev) => ({
        ...prev,
        nombre: nueva.nombre || prev?.nombre,
        slug: nueva.nombre ? slugify(nueva.nombre) : prev?.slug,
        descripcion_corta: nueva.descripcion_corta || prev?.descripcion_corta,
        descripcion: nueva.descripcion || prev?.descripcion,
      }));
      setHistorialIA((prev) => {
        const actualizado = [...prev, nueva];
        setHistorialIAIndex(actualizado.length - 1);
        return actualizado;
      });
      toast.success(
        historialIA.length > 0
          ? `Versión ${historialIA.length + 1} generada — revisala antes de guardar`
          : 'Nombre y descripciones generados — revisalos antes de guardar'
      );
    } catch {
      toast.error('Error de conexión al generar con IA');
    } finally {
      setGenerandoIA(false);
    }
  };

  /** Vuelve a aplicar una versión anterior del historial sin gastar cuota. */
  const aplicarVersionIA = (i: number) => {
    const version = historialIA[i];
    if (!version) return;
    setEditing((prev) => ({
      ...prev,
      nombre: version.nombre || prev?.nombre,
      slug: version.nombre ? slugify(version.nombre) : prev?.slug,
      descripcion_corta: version.descripcion_corta || prev?.descripcion_corta,
      descripcion: version.descripcion || prev?.descripcion,
    }));
    setHistorialIAIndex(i);
  };

  const close = () => { setEditing(null); setIsNew(false); setHistorialIA([]); setHistorialIAIndex(-1); };

  /**
   * Pide al servidor que borre del storage las imágenes que ya no usa nadie.
   * El servidor verifica que no estén en otro producto, en una variante ni en
   * pedidos viejos antes de borrar. Es "mejor esfuerzo": si falla, no afecta
   * al admin (solo queda un archivo de más en el storage).
   */
  const cleanupImages = async (urls: string[]) => {
    const list = [...new Set(urls)];
    if (list.length === 0) return;
    try {
      await fetch('/api/admin/product-images/cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: list }),
      });
    } catch { /* no crítico */ }
  };

  /** Cancela la edición: descarta cambios y borra lo que se subió sin guardar. */
  const cancelEdit = () => {
    void cleanupImages(sessionUploadedRef.current);
    staleUrlsRef.current = [];
    sessionUploadedRef.current = [];
    setNewQueue([]);
    setEditorTarget(null);
    close();
  };

  const setField = (k: keyof Product) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const val = e.target.type === 'number' ? Number(e.target.value) :
                e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value;
    setEditing((prev) => {
      const updated = { ...prev!, [k]: val };
      if (k === 'nombre' && isNew) updated.slug = slugify(String(val));
      return updated;
    });
  };

  const setArrayField = (k: 'colores' | 'talles', val: string) => {
    setEditing((prev) => ({ ...prev!, [k]: val.split(',').map((s) => s.trim()).filter(Boolean) }));
  };

  /** Sube un archivo/blob al bucket y devuelve su URL pública (o null si falla). */
  const uploadToStorage = async (blob: Blob, fileName: string): Promise<string | null> => {
    // ✅ Se sanitiza el nombre: nombres con paréntesis, acentos, apóstrofes, etc.
    // (típico de fotos del celular, ej. "IMG_2024 (3).jpg") quedaban literales
    // en la URL pública y rompían el `background-image: url(...)` de la lupa de
    // zoom (el paréntesis cierra el token url() antes de tiempo → panel negro).
    // Se sacan los acentos y cualquier caracter que no sea letra/número/punto/
    // guion se reemplaza por "-".
    const cleanName = fileName
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // saca acentos (á→a, ñ→n, etc.)
      .replace(/[^a-zA-Z0-9.-]+/g, '-')                  // cualquier otro caracter → "-"
      .replace(/-+/g, '-');                              // colapsa guiones repetidos
    const path = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${cleanName}`;
    const { error } = await supabase.storage
      .from('products')
      .upload(path, blob, { upsert: false, contentType: blob.type || 'image/jpeg' });
    if (error) return null;
    const { data: { publicUrl } } = supabase.storage.from('products').getPublicUrl(path);
    sessionUploadedRef.current.push(publicUrl);
    return publicUrl;
  };

  /** El admin eligió archivos: se encolan para pasarlos por el editor antes de subir. */
  const startUpload = (files: FileList) => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (list.length === 0) return;
    queueUploadedCount.current = 0;
    setNewQueue(list);
  };

  /** Pasa a la siguiente foto de la cola (o termina y avisa cuántas se subieron). */
  const advanceQueue = () => {
    const rest = newQueue.slice(1);
    setNewQueue(rest);
    if (rest.length === 0) {
      const n = queueUploadedCount.current;
      if (n > 0) toast.success(`${n} imagen${n !== 1 ? 'es' : ''} subida${n !== 1 ? 's' : ''}`);
    }
  };

  /** Foto nueva: `result` es la versión editada, o null para subir el original tal cual. */
  const handleNewConfirm = async (result: Blob | null) => {
    const file = newQueue[0];
    if (!file) return;
    setEditorBusy(true);
    try {
      const base = file.name.replace(/\.[^.]+$/, '') || 'imagen';
      let url: string | null;
      if (result) {
        url = await uploadToStorage(result, `${base}.jpg`);
      } else {
        // "Subir sin editar": igual se reduce (máx. 1600 px) para no subir el original de 4–8 MB.
        const reducida = await reducirImagen(file);
        url = reducida === file
          ? await uploadToStorage(file, file.name)
          : await uploadToStorage(reducida, `${base}.jpg`);
      }
      if (url) {
        queueUploadedCount.current += 1;
        setEditing((prev) => ({ ...prev!, imagenes: [...(prev?.imagenes ?? []), url] }));
      } else {
        toast.error(`No se pudo subir "${file.name}"`);
      }
    } finally {
      setEditorBusy(false);
      advanceQueue();
    }
  };

  /**
   * Imagen ya subida, editada: se sube la versión nueva y reemplaza a la vieja
   * en el mismo lugar (mismo orden). La vieja se borra del storage recién
   * cuando el producto se guarda (ver handleSave): si se cancela el formulario,
   * el producto sigue apuntando a la original y no se rompe nada.
   */
  const handleExistingConfirm = async (result: Blob | null) => {
    if (!editorTarget || !result) return;
    const oldUrl = editorTarget.url;
    setEditorBusy(true);
    try {
      const newUrl = await uploadToStorage(result, 'imagen-editada.jpg');
      if (!newUrl) { toast.error('No se pudo subir la imagen editada'); return; }
      setEditing((prev) => ({
        ...prev!,
        imagenes: (prev?.imagenes ?? []).map((u) => (u === oldUrl ? newUrl : u)),
      }));
      staleUrlsRef.current.push(oldUrl);
      setEditorTarget(null);
      toast.success('Imagen actualizada — se aplica al guardar el producto');
    } finally {
      setEditorBusy(false);
    }
  };

  const removeImage = (url: string) => {
    setEditing((prev) => ({ ...prev!, imagenes: prev!.imagenes!.filter((i) => i !== url) }));
    // El archivo se borra del storage recién al guardar el producto (y solo si
    // ningún otro producto, variante o pedido lo usa — lo verifica el servidor).
    staleUrlsRef.current.push(url);
  };

  // Reordena el array de imágenes moviendo la de `from` a la posición `to`.
  // La primera imagen del array (posición 0) es la que se usa como foto
  // principal/miniatura en las listas y grillas de producto.
  const reorderImages = (from: number, to: number) => {
    if (from === to) return;
    setEditing((prev) => {
      const imgs = [...(prev?.imagenes ?? [])];
      const [moved] = imgs.splice(from, 1);
      imgs.splice(to, 0, moved);
      return { ...prev!, imagenes: imgs };
    });
  };

  const handleImgDragStart = (index: number) => (e: React.DragEvent<HTMLDivElement>) => {
    setDraggedImgIndex(index);
    // Necesario en Firefox para que el drag se dispare correctamente.
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };
  const handleImgDragOver = (index: number) => (e: React.DragEvent<HTMLDivElement>) => {
    // Si lo que se arrastra es un archivo de la computadora (no una miniatura), lo
    // maneja la zona de subida que contiene a las miniaturas: acá no se interviene.
    if (draggedImgIndex === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (draggedImgIndex !== index) setDragOverImgIndex(index);
  };
  const handleImgDrop = (index: number) => (e: React.DragEvent<HTMLDivElement>) => {
    if (draggedImgIndex === null) return; // archivo externo: lo recibe la zona de subida
    e.preventDefault();
    reorderImages(draggedImgIndex, index);
    setDraggedImgIndex(null);
    setDragOverImgIndex(null);
  };
  const handleImgDragEnd = () => {
    setDraggedImgIndex(null);
    setDragOverImgIndex(null);
  };

  // ── Subir imágenes arrastrándolas desde la computadora ─────────────────────
  const dragHasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

  const onFilesDragEnter = (e: React.DragEvent) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    dragDepth.current += 1; // dragenter/dragleave también saltan al pasar por los hijos
    setFilesOver(true);
  };
  const onFilesDragOver = (e: React.DragEvent) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault(); // sin esto el navegador no permite soltar
    e.dataTransfer.dropEffect = 'copy';
  };
  const onFilesDragLeave = (e: React.DragEvent) => {
    if (!dragHasFiles(e)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setFilesOver(false);
  };
  const onFilesDrop = (e: React.DragEvent) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setFilesOver(false);
    if (editorBusy) return;
    const files = e.dataTransfer.files;
    if (!files || files.length === 0) {
      // Pasa al arrastrar una imagen desde una página web: el navegador manda un enlace, no el archivo.
      toast.error('Arrastrá archivos desde tu computadora (no desde una página web)');
      return;
    }
    if (!Array.from(files).some((f) => f.type.startsWith('image/'))) {
      toast.error('Solo se pueden subir imágenes (JPG, PNG, WebP…)');
      return;
    }
    startUpload(files);
  };

  // Mientras el formulario está abierto, soltar un archivo FUERA de la zona de
  // subida haría que el navegador lo abra en la pestaña y se perdería lo cargado.
  // Se evita; la zona de subida recibe el archivo igual (ver onFilesDrop).
  const formOpen = editing !== null;
  useEffect(() => {
    if (!formOpen) return;
    const stop = (e: DragEvent) => {
      if (Array.from(e.dataTransfer?.types ?? []).includes('Files')) e.preventDefault();
    };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  }, [formOpen]);

  const [videoInput, setVideoInput] = useState('');
  const addVideo = () => {
    const url = videoInput.trim();
    if (!url) return;
    if (!/^https?:\/\//.test(url)) { toast.error('Ingresá una URL válida (http/https)'); return; }
    setEditing((prev) => ({ ...prev!, videos: [...(prev?.videos ?? []), url] }));
    setVideoInput('');
  };
  const removeVideo = (url: string) => {
    setEditing((prev) => ({ ...prev!, videos: (prev?.videos ?? []).filter((v) => v !== url) }));
  };

  const handleSave = async () => {
    if (!editing?.nombre || !editing.slug) { toast.error('Nombre y slug son requeridos'); return; }
    setSaving(true);
    try {
      const payload = {
        nombre:              editing.nombre,
        slug:                editing.slug,
        descripcion:         editing.descripcion   || null,
        descripcion_corta:   editing.descripcion_corta || null,
        imagenes:            editing.imagenes       ?? [],
        videos:              editing.videos         ?? [],
        stock_unidades:      Number(editing.stock_unidades ?? 0),
        // Media docena es opcional: si el campo quedó vacío/0, el producto
        // solo se vende por docena completa (o por curva/pack surtido).
        precio_media_docena: editing.precio_media_docena ? Number(editing.precio_media_docena) : null,
        precio_docena:         Number(editing.precio_docena ?? 0),
        precio_tiers:          editing.precio_tiers ?? [],
        // Canal minorista desactivado (venta solo mayorista). Se conservan
        // estos campos en la DB por si se reactiva en el futuro, pero el
        // formulario ya no los ofrece.
        venta_minorista:       false,
        venta_mayorista:       true,
        precio_unitario:       editing.precio_unitario ? Number(editing.precio_unitario) : null,
        stock_minorista_min:   Number(editing.stock_minorista_min ?? 1),
        stock_minorista_max:   Number(editing.stock_minorista_max ?? 12),
        colores:             editing.colores        ?? [],
        talles:              editing.talles         ?? [],
        categoria:           editing.categoria      || 'otro',
        activo:              editing.activo         ?? true,
        destacado:           editing.destacado      ?? false,
      };

      if (isNew) {
        const res = await fetch('/api/admin/products', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const { data, error } = await res.json();
        if (error) throw new Error(error);
        setProducts((prev) => [data, ...prev]);
        toast.success('Producto creado');
      } else {
        const res = await fetch(`/api/admin/products/${editing.id}`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const { data, error } = await res.json();
        if (error) throw new Error(error);
        setProducts((prev) => prev.map((p) => p.id === editing.id ? data : p));
        toast.success('Producto actualizado');
      }
      // Producto guardado: ahora sí se borran del storage las imágenes
      // reemplazadas y las que se subieron y quedaron fuera del producto.
      const finalImgs = payload.imagenes;
      void cleanupImages([
        ...staleUrlsRef.current,
        ...sessionUploadedRef.current.filter((u) => !finalImgs.includes(u)),
      ]);
      staleUrlsRef.current = [];
      sessionUploadedRef.current = [];
      close();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error al guardar');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('¿Eliminar este producto? Esta acción no se puede deshacer.')) return;
    const res  = await fetch(`/api/admin/products/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.error) { toast.error(data.error); return; }
    setProducts((prev) => prev.filter((p) => p.id !== id));
    toast.success('Producto eliminado');
  };

  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const handleDownloadPriceList = async () => {
    setDownloadingPdf(true);
    try {
      const res = await fetch('/api/admin/price-list');
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? 'No se pudo generar el PDF');
      }
      const blob = await res.blob();
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href = url;
      a.download = `lista-precios-mayorista-${new Date().toISOString().slice(0, 10)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error al descargar el PDF');
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap gap-3 mb-3">
        <div className="relative flex-1 min-w-55">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar productos…" className="input-base pl-9 py-2 text-sm" />
        </div>
        <button onClick={handleDownloadPriceList} disabled={downloadingPdf} className="btn-ghost gap-2 text-sm border border-border">
          <FileDown size={16} /> {downloadingPdf ? 'Generando…' : 'Lista de precios (PDF)'}
        </button>
        <button onClick={openNew} className="btn-primary gap-2 text-sm">
          <Plus size={16} /> Nuevo producto
        </button>
      </div>

      {/* ✅ FIX: filtro de stock bajo, ahora sí conectado con el link del dashboard */}
      {soloStockBajo && (
        <button onClick={() => setSoloStockBajo(false)}
          className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-yellow-100 dark:bg-yellow-950/40 text-yellow-800 dark:text-yellow-400 px-3 py-1.5 text-xs font-medium">
          ⚠️ Mostrando solo stock bajo (&lt;12 uds) <X size={12} />
        </button>
      )}

      {/* Products table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-surface-2">
              <tr className="text-left text-xs text-muted">
                <th className="p-2 sm:p-3">Producto</th>
                <th className="p-2 sm:p-3">Stock</th>
                <th className="p-2 sm:p-3 hidden sm:table-cell">½ Docena</th>
                <th className="p-2 sm:p-3">Docena</th>
                <th className="p-2 sm:p-3 hidden md:table-cell">Estado</th>
                <th className="p-2 sm:p-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-surface-2 transition-colors">
                  <td className="p-2 sm:p-3 max-w-35 sm:max-w-none">
                    <div className="flex items-center gap-2 sm:gap-3">
                      <div className="relative h-9 w-9 sm:h-10 sm:w-10 overflow-hidden rounded-lg bg-surface-2 shrink-0">
                        {p.imagenes[0]
                          ? <Image src={p.imagenes[0]} alt={p.nombre} fill className="object-cover" sizes="40px" />
                          : <Package size={16} className="m-auto text-muted absolute inset-0" />}
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium line-clamp-1 flex flex-wrap items-center gap-1.5">
                          {p.nombre}
                          {!p.venta_mayorista && (
                            <span className="badge bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400 text-[10px] shrink-0">
                              Solo minorista
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted line-clamp-1">{p.slug} · {categoriaLabel(p.categoria)}</p>
                        {/* En mobile la columna Estado se oculta (poco ancho disponible):
                            se muestra acá, debajo del nombre, para no perder la info. */}
                        <div className="flex items-center gap-1 mt-1 md:hidden">
                          <span className={`badge ${p.activo ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                            {p.activo ? 'Activo' : 'Inactivo'}
                          </span>
                          {p.destacado && <span className="badge bg-brand-100 text-brand-700">Destacado</span>}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="p-2 sm:p-3">
                    <span className={`font-semibold ${p.stock_unidades < 12 ? 'text-red-500' : p.stock_unidades < 30 ? 'text-yellow-500' : 'text-green-600'}`}>
                      {p.stock_unidades}
                    </span>
                  </td>
                  <td className="p-2 sm:p-3 text-brand-600 font-medium hidden sm:table-cell">{p.precio_media_docena != null ? formatPrice(p.precio_media_docena) : <span className="text-muted text-xs">— (no ofrece)</span>}</td>
                  <td className="p-2 sm:p-3 text-brand-600 font-medium whitespace-nowrap">{formatPrice(p.precio_docena)}</td>
                  <td className="p-2 sm:p-3 hidden md:table-cell">
                    <span className={`badge ${p.activo ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                      {p.activo ? 'Activo' : 'Inactivo'}
                    </span>
                    {p.destacado && <span className="badge bg-brand-100 text-brand-700 ml-1">Destacado</span>}
                  </td>
                  <td className="p-2 sm:p-3 text-right">
                    <div className="flex justify-end gap-0.5 sm:gap-1">
                      <button onClick={() => openEdit(p)} className="btn-ghost p-1.5 text-muted hover:text-brand-600">
                        <Pencil size={14} />
                      </button>
                      {/* Duplicar por canal (mayorista↔minorista) desactivado junto con el
                          canal minorista. La función duplicateAsChannel queda en el código
                          por si se reactiva ese canal más adelante. */}
                      <button onClick={() => handleDelete(p.id)} className="btn-ghost p-1.5 text-muted hover:text-red-500">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <p className="py-12 text-center text-sm text-muted">No hay productos.</p>
          )}
        </div>
      </div>

      {/* Editor de imágenes: fotos nuevas (antes de subir) */}
      {newQueue[0] && (
        <ImageEditorModal
          key={`new-${newQueue[0].name}-${newQueue[0].size}-${newQueue.length}`}
          source={newQueue[0]}
          mode="new"
          title={`${newQueue[0].name}${newQueue.length > 1 ? ` — faltan ${newQueue.length - 1} más` : ''}`}
          busy={editorBusy}
          onCancel={advanceQueue}
          onConfirm={handleNewConfirm}
        />
      )}
      {/* Editor de imágenes: imagen ya subida (se abre al tocar una miniatura) */}
      {editorTarget && (
        <ImageEditorModal
          key={editorTarget.url}
          source={editorTarget.url}
          mode="existing"
          busy={editorBusy}
          onCancel={() => setEditorTarget(null)}
          onConfirm={handleExistingConfirm}
        />
      )}

      {/* Edit/Create modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 animate-fade-in"
          onClick={(e) => e.target === e.currentTarget && cancelEdit()}>
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-surface shadow-2xl animate-scale-in">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <h2 className="font-semibold">{isNew ? 'Nuevo producto' : 'Editar producto'}</h2>
              <button onClick={cancelEdit} className="btn-ghost p-1.5"><X size={18} /></button>
            </div>

            <div className="p-6 space-y-5">
              {/* Images — también se pueden arrastrar archivos desde la computadora y soltarlos acá */}
              <div
                className="relative rounded-xl"
                onDragEnter={onFilesDragEnter}
                onDragOver={onFilesDragOver}
                onDragLeave={onFilesDragLeave}
                onDrop={onFilesDrop}
              >
                {filesOver && (
                  <div className="pointer-events-none absolute -inset-2 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-brand-400 bg-brand-500/10 backdrop-blur-[1px]">
                    <p className="flex items-center gap-2 text-sm font-medium text-brand-600">
                      <Upload size={16} /> Soltá las imágenes acá para subirlas
                    </p>
                  </div>
                )}
                <p className="text-xs font-medium mb-2">
                  Imágenes <span className="text-muted font-normal">(arrastrá para reordenar — la primera es la principal — tocá una para verla, recortarla o rotarla)</span>
                </p>
                <div className="flex flex-wrap gap-2 mb-2">
                  {(editing.imagenes ?? []).map((url, index) => (
                    <div
                      key={url}
                      draggable
                      onDragStart={handleImgDragStart(index)}
                      onDragOver={handleImgDragOver(index)}
                      onDrop={handleImgDrop(index)}
                      onDragEnd={handleImgDragEnd}
                      onClick={() => setEditorTarget({ url })}
                      title="Tocá para ver, recortar o rotar"
                      className={`relative h-16 w-16 cursor-pointer active:cursor-grabbing rounded-lg transition-opacity ring-offset-2 ${
                        draggedImgIndex === index ? 'opacity-40' : ''
                      } ${dragOverImgIndex === index && draggedImgIndex !== index ? 'ring-2 ring-brand-400' : ''}`}
                    >
                      <Image src={url} alt="" fill className="rounded-lg object-cover pointer-events-none" sizes="64px" />
                      {index === 0 && (
                        <span className="absolute bottom-0 left-0 right-0 rounded-b-lg bg-black/60 py-0.5 text-center text-[9px] leading-none text-white">
                          Principal
                        </span>
                      )}
                      <span className="pointer-events-none absolute left-1 top-1 rounded-full bg-black/60 p-1 text-white">
                        <Pencil size={9} />
                      </span>
                      <button onClick={(e) => { e.stopPropagation(); removeImage(url); }}
                        className="absolute -right-1 -top-1 rounded-full bg-red-500 p-0.5 text-white">
                        <X size={10} />
                      </button>
                    </div>
                  ))}
                  <label className="flex h-16 w-16 cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-border hover:border-brand-400 transition-colors">
                    <input type="file" multiple accept="image/*" className="hidden"
                      onChange={(e) => { if (e.target.files) startUpload(e.target.files); e.target.value = ''; }} />
                    {editorBusy ? <span className="text-xs text-muted">...</span> : <Upload size={16} className="text-muted" />}
                  </label>
                </div>
                <p className="mb-2 hidden text-[11px] text-muted sm:block">
                  En la computadora también podés arrastrar las fotos desde una carpeta y soltarlas en esta zona.
                </p>
                {(editing.imagenes?.length ?? 0) > 0 && (
                  <div className="space-y-1.5">
                    <button
                      onClick={generarConIA}
                      type="button"
                      disabled={generandoIA}
                      className="text-[11px] text-brand-600 hover:underline flex items-center gap-1 disabled:opacity-50 disabled:no-underline"
                      title={
                        historialIA.length > 0
                          ? 'Le pide al modelo una versión distinta a las anteriores (no repite lo mismo con otras palabras)'
                          : 'Analiza las fotos + categoría/colores/talles cargados y completa nombre, descripción corta y descripción completa'
                      }
                    >
                      {generandoIA
                        ? '✨ Generando con IA…'
                        : historialIA.length > 0
                          ? '🔁 No me convence, generar otra versión'
                          : '✨ Generar nombre y descripciones con IA'}
                    </button>
                    {historialIA.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] text-muted">Versiones:</span>
                        {historialIA.map((_, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => aplicarVersionIA(i)}
                            title="Volver a aplicar esta versión (no gasta cuota de IA)"
                            className={`rounded-full px-2 py-0.5 text-[10px] transition-colors ${
                              i === historialIAIndex
                                ? 'bg-brand-600 text-white'
                                : 'bg-surface-2 text-muted hover:bg-border'
                            }`}
                          >
                            {i + 1}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Videos */}
              <div>
                <p className="text-xs font-medium mb-2">Videos (URL de YouTube, Vimeo o .mp4 directo)</p>
                <div className="space-y-1.5 mb-2">
                  {(editing.videos ?? []).map((url) => (
                    <div key={url} className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5">
                      <Video size={13} className="text-muted shrink-0" />
                      <span className="text-xs truncate flex-1">{url}</span>
                      <button onClick={() => removeVideo(url)} className="text-muted hover:text-red-500 shrink-0">
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={videoInput}
                    onChange={(e) => setVideoInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addVideo())}
                    placeholder="https://youtube.com/watch?v=..."
                    className="input-base text-xs flex-1"
                  />
                  <button onClick={addVideo} className="btn-secondary text-xs px-3">Agregar</button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium mb-1">Nombre *</label>
                  <input value={editing.nombre ?? ''} onChange={setField('nombre')} className="input-base" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Slug</label>
                  <input value={editing.slug ?? ''} onChange={setField('slug')} className="input-base font-mono text-xs" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Categoría</label>
                <select value={editing.categoria ?? 'otro'} onChange={setField('categoria')} className="input-base">
                  {CATEGORIAS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium">Descripción corta</label>
                  {editing.id && (
                    <button
                      onClick={generarDescripcionSurtido}
                      type="button"
                      className="text-[10px] text-brand-600 hover:underline flex items-center gap-1"
                      title="Mayorista: arma el texto desde Colores/Talles cargados. Minorista: lee el stock real por variante."
                    >
                      ✨ Generar desde stock real
                    </button>
                  )}
                </div>
                <input value={editing.descripcion_corta ?? ''} onChange={setField('descripcion_corta')} className="input-base" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Descripción completa</label>
                <textarea value={editing.descripcion ?? ''} onChange={setField('descripcion')}
                  rows={3} className="input-base resize-none" />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Stock (unidades)</label>
                  <input type="number" min="0" value={editing.stock_unidades ?? 0} onChange={setField('stock_unidades')} className="input-base" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Precio ½ docena <span className="text-muted font-normal">(opcional)</span>
                  </label>
                  <input type="number" min="0" step="0.01" value={editing.precio_media_docena ?? ''}
                    onChange={setField('precio_media_docena')} placeholder="Dejar vacío si no se vende por ½ docena"
                    className="input-base" />
                  <p className="text-[10px] text-muted mt-1">
                    Vacío = este producto solo se vende por docena completa o por curva/pack surtido.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Precio docena</label>
                  <input type="number" min="0" step="0.01" value={editing.precio_docena ?? 0} onChange={setField('precio_docena')} className="input-base" />
                </div>

                {/* ── Precio escalonado por volumen (quiebre de precio) ── */}
                <div className="col-span-full rounded-xl border border-border bg-surface-2 p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <TrendingDown size={16} className="text-brand-600" />
                    <p className="text-sm font-semibold">Precio por volumen (opcional)</p>
                  </div>
                  <p className="text-xs text-muted mb-3">
                    Definí escalones de descuento por cantidad de docenas. Ej: comprando 5 docenas o más, precio más bajo por docena.
                  </p>
                  <div className="space-y-2">
                    {(editing.precio_tiers ?? []).map((tier, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <span className="text-xs text-muted w-10">Desde</span>
                        <input
                          type="number" min="1" placeholder="Docenas"
                          value={tier.min_docenas}
                          onChange={(e) => {
                            const tiers = [...(editing.precio_tiers ?? [])];
                            tiers[idx] = { ...tiers[idx], min_docenas: Number(e.target.value) };
                            setEditing((prev) => ({ ...prev, precio_tiers: tiers }));
                          }}
                          className="input-base w-24"
                        />
                        <span className="text-xs text-muted">docenas →</span>
                        <input
                          type="number" min="0" step="0.01" placeholder="Precio c/u"
                          value={tier.precio_docena}
                          onChange={(e) => {
                            const tiers = [...(editing.precio_tiers ?? [])];
                            tiers[idx] = { ...tiers[idx], precio_docena: Number(e.target.value) };
                            setEditing((prev) => ({ ...prev, precio_tiers: tiers }));
                          }}
                          className="input-base flex-1"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const tiers = (editing.precio_tiers ?? []).filter((_, i) => i !== idx);
                            setEditing((prev) => ({ ...prev, precio_tiers: tiers }));
                          }}
                          className="btn-ghost p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const tiers: PriceTier[] = [...(editing.precio_tiers ?? []), { min_docenas: 5, precio_docena: Number(editing.precio_docena ?? 0) }];
                        setEditing((prev) => ({ ...prev, precio_tiers: tiers }));
                      }}
                      className="btn-ghost text-xs text-brand-600"
                    >
                      <Plus size={14} /> Agregar escalón
                    </button>
                  </div>
                  {(editing.precio_tiers?.length ?? 0) > 0 && (
                    <p className="text-[10px] text-amber-600 bg-amber-50 dark:bg-amber-950/20 rounded-lg px-2 py-1.5 mt-2">
                      ⚠️ Cada escalón debe tener menos docenas mínimas que el siguiente. El sistema aplica automáticamente el escalón más alto alcanzado por la cantidad comprada.
                    </p>
                  )}
                </div>

                {/*
                  Canal minorista (venta por unidad individual) desactivado por
                  decisión de negocio: todo se vende mayorista, por docena
                  (obligatoria) y ½ docena (opcional) o por curva/pack surtido.
                  Se dejan venta_mayorista=true / venta_minorista=false fijos
                  en el submit. Los controles de este canal (toggle mayorista/
                  minorista, precio por unidad, mínimos/máximos) se quitaron
                  del formulario pero la lógica sigue en el código y los datos
                  siguen en la DB por si se reactiva en el futuro.
                */}

                {/* ── Variantes talla/color — solo si el producto ya existe ── */}
                {editing.venta_minorista && editing.id && (
                  <ProductVariantsManager productId={editing.id} />
                )}
                {editing.venta_minorista && !editing.id && (
                  <p className="text-xs text-amber-600 bg-amber-50 dark:bg-amber-950/20 rounded-lg px-3 py-2">
                    Guardá el producto primero para poder agregar variantes de talla/color.
                  </p>
                )}
                <div style={{display:'none'}}>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium mb-1">Colores (separados por coma)</label>
                  <input value={(editing.colores ?? []).join(', ')} onChange={(e) => setArrayField('colores', e.target.value)} className="input-base" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Talles (separados por coma)</label>
                  <input value={(editing.talles ?? []).join(', ')} onChange={(e) => setArrayField('talles', e.target.value)} className="input-base" />
                </div>
              </div>

              <div className="flex gap-6">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={editing.activo ?? true}
                    onChange={(e) => setEditing((p) => ({ ...p!, activo: e.target.checked }))}
                    className="accent-brand-500 h-4 w-4" />
                  Activo
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={editing.destacado ?? false}
                    onChange={(e) => setEditing((p) => ({ ...p!, destacado: e.target.checked }))}
                    className="accent-brand-500 h-4 w-4" />
                  Destacado en inicio
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-border px-6 py-4">
              <button onClick={cancelEdit} className="btn-secondary">Cancelar</button>
              <button onClick={handleSave} disabled={saving} className="btn-primary">
                {saving ? 'Guardando…' : isNew ? 'Crear producto' : 'Guardar cambios'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}