import fs from 'fs';
import path from 'path';

/**
 * El botón de compra tiene que quedar cerca de los precios (visible sin bajar
 * toda la página en escritorio), y no después de los bloques informativos
 * largos (stock, "así viene surtida"). Si alguien reordena la página, que sea
 * a propósito.
 */
const page = fs.readFileSync(path.resolve(__dirname, '..', 'app', 'productos', '[slug]', 'page.tsx'), 'utf8');
const pos = (marca: string) => {
  const i = page.indexOf(marca);
  if (i === -1) throw new Error(`No se encontró en la página: ${marca}`);
  return i;
};

describe('página de producto: orden de la columna de información', () => {
  it('precios → zona de compra → garantías → stock → surtido → WhatsApp → descripción', () => {
    const orden = [
      pos('{/* Pack prices'),
      pos('{/* Precio escalonado por volumen'),
      pos('id="comprar"'),
      pos('<ProductTrustRow />'),
      pos('{/* Stock indicator'),
      pos('Así viene surtida de fábrica'),
      pos('<ProductWhatsAppButton'),
      pos('<p className="text-sm font-medium mb-2">Descripción</p>'),
    ];
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
  });

  it('el breadcrumb de "Productos" apunta a una página real del catálogo', () => {
    expect(page).toContain("{ name: 'Productos', url: '/productos' }");
    expect(page).not.toContain("url: '/#catalogo'");
  });

  it('no quedan emojis sueltos en los bloques de la ficha', () => {
    for (const emoji of ['💰', '🏭', '❌']) expect(page).not.toContain(emoji);
  });
});