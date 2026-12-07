import { normalizeOrderQuery, escapeLike, idPrefixRange, MIN_SEARCH_LENGTH, MAX_SEARCH_LENGTH } from '@/lib/orderSearch';

describe('normalizeOrderQuery', () => {
  it('devuelve null si no es texto o es muy corto', () => {
    expect(normalizeOrderQuery(undefined)).toBeNull();
    expect(normalizeOrderQuery(null)).toBeNull();
    expect(normalizeOrderQuery(123)).toBeNull();
    expect(normalizeOrderQuery('ab')).toBeNull();
    expect(normalizeOrderQuery('  a  ')).toBeNull();
    expect(MIN_SEARCH_LENGTH).toBe(3);
  });

  it('recorta espacios y colapsa los repetidos', () => {
    expect(normalizeOrderQuery('  Juan    Perez ')).toBe('Juan Perez');
  });

  it('saca comodines "*" y caracteres de control', () => {
    expect(normalizeOrderQuery('ju*an')).toBe('ju an');
    expect(normalizeOrderQuery('juan\u0000\n')).toBe('juan');
  });

  it('limita el largo', () => {
    expect(normalizeOrderQuery('a'.repeat(500))!.length).toBe(MAX_SEARCH_LENGTH);
  });
});

describe('escapeLike', () => {
  it('escapa %, _ y \\ para buscarlos como texto', () => {
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
    expect(escapeLike('juan')).toBe('juan');
  });
});

describe('idPrefixRange', () => {
  it('arma el rango de UUID para un código de 8 caracteres', () => {
    expect(idPrefixRange('2FDC2C51')).toEqual({
      lo: '2fdc2c51-0000-0000-0000-000000000000',
      hi: '2fdc2c51-ffff-ffff-ffff-ffffffffffff',
    });
  });

  it('acepta un comienzo corto y el # del código', () => {
    expect(idPrefixRange('#2fdc')).toEqual({
      lo: '2fdc0000-0000-0000-0000-000000000000',
      hi: '2fdcffff-ffff-ffff-ffff-ffffffffffff',
    });
  });

  it('devuelve null si no es un prefijo hexadecimal de 3 a 8 caracteres', () => {
    expect(idPrefixRange('juan')).toBeNull();
    expect(idPrefixRange('2f')).toBeNull();
    expect(idPrefixRange('2fdc2c51a')).toBeNull();
    expect(idPrefixRange('2fdc 2c')).toBeNull();
  });
});