import Link from 'next/link';
import { ShoppingBag, Receipt, Truck, ArrowRight } from 'lucide-react';
import { AnimateIn, StaggerGrid, StaggerItem } from '@/components/common/AnimateIn';

const PASOS = [
  {
    icon:  ShoppingBag,
    title: 'Elegí tu pack',
    desc:  'Por docena cerrada, o media docena en los productos que la ofrecen. Talles y colores surtidos.',
  },
  {
    icon:  Receipt,
    title: 'Pagá y confirmá',
    desc:  'Transferencia, efectivo o cuenta corriente. Si transferís, subís el comprobante desde tu pedido.',
  },
  {
    icon:  Truck,
    title: 'Recibí o retirá',
    desc:  'Envíos a todo el país, o retiro en el local con tu código de retiro.',
  },
] as const;

/**
 * Franja de 3 pasos para quien compra por primera vez. Es Server Component a
 * propósito: no necesita interactividad, así que no suma JavaScript al cliente.
 */
export function HowToBuy() {
  return (
    <section aria-labelledby="como-comprar" className="mx-auto max-w-7xl px-4 pb-20">
      <AnimateIn className="mb-6">
        <span className="text-xs font-semibold uppercase tracking-wide text-accent-600 dark:text-accent-300">
          Cómo comprar
        </span>
        <h2 id="como-comprar" className="font-display text-3xl font-bold mt-1">Comprar es simple</h2>
      </AnimateIn>

      <StaggerGrid className="grid gap-4 md:grid-cols-3">
        {PASOS.map(({ icon: Icon, title, desc }, i) => (
          <StaggerItem key={title} className="card-hover relative p-6">
            <span
              className="absolute right-4 top-4 flex h-7 w-7 items-center justify-center rounded-full bg-accent-100 text-xs font-bold text-accent-700 dark:bg-accent-700/30 dark:text-accent-300"
              aria-hidden="true"
            >
              {i + 1}
            </span>
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-500 dark:bg-brand-900/40">
              <Icon size={20} />
            </div>
            <h3 className="mt-4 text-base font-semibold">{title}</h3>
            <p className="mt-1 text-sm text-muted">{desc}</p>
          </StaggerItem>
        ))}
      </StaggerGrid>

      <AnimateIn className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-center">
        <Link href="/como-comprar" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline dark:text-brand-300">
          Ver la guía completa para comprar <ArrowRight size={15} />
        </Link>
        <Link href="/faq" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline dark:text-brand-300">
          ¿Tenés dudas? Mirá las preguntas frecuentes <ArrowRight size={15} />
        </Link>
      </AnimateIn>
    </section>
  );
}