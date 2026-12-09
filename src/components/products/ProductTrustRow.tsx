import { Truck, CreditCard, Store } from 'lucide-react';

// Mismos mensajes que la portada (beneficios) y "Cómo comprar".
const ITEMS = [
  { icon: Truck,      title: 'Envíos a todo el país',  desc: 'Coordinamos el envío con vos' },
  { icon: CreditCard, title: 'Compra segura',          desc: 'Transferencia, efectivo o pago contra entrega' },
  { icon: Store,      title: 'Retiro en el local',     desc: 'Con tu código de retiro' },
] as const;

/**
 * Tres garantías junto al botón de compra, para resolver las dudas típicas
 * (¿envían?, ¿cómo pago?, ¿puedo retirar?) justo donde se decide. Server
 * Component: no suma JavaScript al cliente.
 */
export function ProductTrustRow() {
  return (
    <ul className="grid gap-3 rounded-xl border border-border bg-surface-2/40 p-4 sm:grid-cols-3" aria-label="Condiciones de compra">
      {ITEMS.map(({ icon: Icon, title, desc }) => (
        <li key={title} className="flex items-start gap-2.5">
          <Icon size={18} className="mt-0.5 shrink-0 text-brand-600" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold leading-tight">{title}</p>
            <p className="mt-0.5 text-xs text-muted">{desc}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}