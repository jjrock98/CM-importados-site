/**
 * /.well-known/ard.json — manifiesto ARD (Agentic Resource Discovery).
 *
 * ARD es un estándar para que agentes de IA descubran los "recursos agénticos" de un
 * dominio: servidores MCP, agentes A2A, skills. Esta tienda no publica ninguno, así
 * que el catálogo se declara VACÍO — es lo verdadero, y es un manifiesto válido:
 * lo que exige la especificación es el arreglo `entries` (puede estar vacío).
 *
 * Por qué existe: PageSpeed (categoría "Navegación agéntica") marcaba un error
 * porque no pudo cargar el manifiesto. Sirviéndolo siempre, desde código y sin
 * consultar la base de datos, la auditoría lo encuentra y lo valida.
 *
 * Si algún día se publica un servidor MCP u otro recurso, se agrega acá como una
 * entrada con exactamente uno de `url` o `data`, por ejemplo:
 *   { identifier: 'urn:air:mc-importados.shop:tienda:catalogo',
 *     displayName: 'Catálogo', type: 'application/mcp-server-card+json',
 *     url: 'https://www.mc-importados.shop/…', representativeQueries: ['…'] }
 *
 * No se publica ningún recurso sin que exista de verdad: un manifiesto que apunta a
 * algo inexistente haría fallar la misma auditoría que esto resuelve.
 */
export const dynamic = 'force-static';

export function GET() {
  return Response.json(
    { entries: [] },
    { headers: { 'Cache-Control': 'public, max-age=86400' } },
  );
}