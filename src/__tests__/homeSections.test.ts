import { buildCategoryTiles } from '@/lib/homeSections';

describe('buildCategoryTiles', () => {
  it('una baldosa por categoría, con la foto del primer producto que la tenga', () => {
    const tiles = buildCategoryTiles([
      { categoria: 'calzado',    imagenes: ['https://x/calzado-1.jpg', 'https://x/calzado-2.jpg'] },
      { categoria: 'calzado',    imagenes: ['https://x/calzado-3.jpg'] },
      { categoria: 'pantalones', imagenes: ['https://x/pantalon-1.jpg'] },
    ]);
    expect(tiles).toEqual([
      { value: 'calzado',    label: 'Calzado',    image: 'https://x/calzado-1.jpg' },
      { value: 'pantalones', label: 'Pantalones', image: 'https://x/pantalon-1.jpg' },
    ]);
  });

  it('omite "otro" y las categorías sin foto', () => {
    const tiles = buildCategoryTiles([
      { categoria: 'otro',     imagenes: ['https://x/otro.jpg'] },
      { categoria: 'remeras',  imagenes: [] },
      { categoria: 'bermudas', imagenes: null },
      { categoria: 'calzado',  imagenes: ['', 'https://x/c.jpg'] },
    ]);
    expect(tiles.map((t) => t.value)).toEqual(['calzado']);
    expect(tiles[0].image).toBe('https://x/c.jpg');
  });

  it('respeta el orden de CATEGORIAS, sin importar el de los productos', () => {
    const tiles = buildCategoryTiles([
      { categoria: 'remeras',    imagenes: ['https://x/r.jpg'] },
      { categoria: 'calzado',    imagenes: ['https://x/c.jpg'] },
      { categoria: 'pantalones', imagenes: ['https://x/p.jpg'] },
    ]);
    expect(tiles.map((t) => t.value)).toEqual(['calzado', 'pantalones', 'remeras']);
  });

  it('ignora filas sin categoría o con categorías desconocidas, y lista vacía = sin baldosas', () => {
    expect(buildCategoryTiles([])).toEqual([]);
    expect(buildCategoryTiles([
      { categoria: null,       imagenes: ['https://x/a.jpg'] },
      { categoria: 'inventada', imagenes: ['https://x/b.jpg'] },
    ])).toEqual([]);
  });
});