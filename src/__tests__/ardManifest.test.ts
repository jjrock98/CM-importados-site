/**
 * @jest-environment node
 */
import { GET } from '@/app/.well-known/ard.json/route';

type Entrada = Record<string, unknown>;

/**
 * Reglas del manifiesto ARD v0.91 que revisa la auditoría "Navegación agéntica" de
 * PageSpeed/Lighthouse (comprobadas contra su validador oficial): un objeto con un
 * arreglo `entries`, y en cada entrada `identifier` (urn:air:…), `displayName`,
 * `type` y exactamente uno de `url` o `data`. Si alguien agrega entradas a mano,
 * esta prueba avisa antes de que PageSpeed lo marque como error.
 */
function problemas(manifiesto: unknown): string[] {
  const out: string[] = [];
  if (typeof manifiesto !== 'object' || manifiesto === null || !Array.isArray((manifiesto as { entries?: unknown }).entries)) {
    return ["Falta el arreglo 'entries'"];
  }
  (manifiesto as { entries: Entrada[] }).entries.forEach((e, i) => {
    if (typeof e.identifier !== 'string' || !/^urn:air:[^:]+:[^:]+:[^:]+/.test(e.identifier)) out.push(`entries[${i}]: identifier inválido`);
    if (typeof e.displayName !== 'string' || !e.displayName) out.push(`entries[${i}]: falta displayName`);
    if (typeof e.type !== 'string' || !e.type.includes('/')) out.push(`entries[${i}]: type inválido`);
    const tiene = ['url', 'data'].filter((k) => e[k] !== undefined);
    if (tiene.length !== 1) out.push(`entries[${i}]: tiene que haber exactamente uno de url o data`);
  });
  return out;
}

describe('/.well-known/ard.json', () => {
  it('responde 200 con JSON', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('application/json');
    expect(res.headers.get('Cache-Control')).toContain('max-age');
  });

  it('declara un catálogo vacío y válido (la tienda no publica servidores MCP ni agentes)', async () => {
    const manifiesto = await GET().json();
    expect(manifiesto).toEqual({ entries: [] });
    expect(problemas(manifiesto)).toEqual([]);
  });

  describe('el validador de reglas (para cuando se agreguen entradas)', () => {
    const buena = { identifier: 'urn:air:mc-importados.shop:tienda:catalogo', displayName: 'Catálogo', type: 'application/mcp-server-card+json', url: 'https://x/y.json' };

    it('acepta una entrada correcta', () => {
      expect(problemas({ entries: [buena] })).toEqual([]);
    });
    it('rechaza lo que Lighthouse marcaría como error', () => {
      expect(problemas({})).toEqual(["Falta el arreglo 'entries'"]);
      expect(problemas({ entries: [{ ...buena, identifier: 'catalogo' }] })).toHaveLength(1);
      expect(problemas({ entries: [{ ...buena, data: {} }] })).toHaveLength(1);        // url Y data
      expect(problemas({ entries: [{ ...buena, url: undefined }] })).toHaveLength(1);  // ni url ni data
      expect(problemas({ entries: [{ ...buena, displayName: '' }] })).toHaveLength(1);
    });
  });
});