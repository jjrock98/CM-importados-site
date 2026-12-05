import { storefrontCsp, storefrontProbePolicy, adminCsp, strictCsp, buildCspHeaders, isStrictRoute, STRICT_ROUTES } from '@/lib/csp';

const directive = (csp: string, name: string) =>
  csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';

describe('CSP', () => {
  const store = storefrontCsp();
  const admin = adminCsp('NONCE123');

  it('ambas políticas bloquean plugins, <base> ajeno y embeber el sitio', () => {
    for (const csp of [store, admin]) {
      expect(directive(csp, 'object-src')).toBe("object-src 'none'");
      expect(directive(csp, 'base-uri')).toBe("base-uri 'self'");
      expect(directive(csp, 'frame-ancestors')).toBe("frame-ancestors 'none'");
    }
  });

  it('el admin exige nonce + strict-dynamic y NO permite scripts inline', () => {
    const script = directive(admin, 'script-src');
    expect(script).toContain("'nonce-NONCE123'");
    expect(script).toContain("'strict-dynamic'");
    expect(script).not.toContain("'unsafe-inline'");
  });

  it('la tienda conserva sus scripts de terceros permitidos', () => {
    const script = directive(store, 'script-src');
    for (const host of ['https://sdk.mercadopago.com', 'https://embed.tawk.to', 'https://*.googletagmanager.com', 'https://www.clarity.ms']) {
      expect(script).toContain(host);
    }
  });

  it('admin y tienda solo difieren en script-src y script-src-attr', () => {
    const sinScript = (csp: string) =>
      csp.split('; ').filter((d) => !d.startsWith('script-src ') && !d.startsWith('script-src-attr ')).join('; ');
    expect(sinScript(admin)).toBe(sinScript(store));
  });

  it('la política estricta prohíbe los manejadores inline (onclick="…")', () => {
    expect(directive(strictCsp('N'), 'script-src-attr')).toBe("script-src-attr 'none'");
    expect(admin).toBe(strictCsp('NONCE123')); // adminCsp es un alias
  });

  it('las dos políticas limitan el manifest y los datos de la app', () => {
    for (const csp of [store, admin]) expect(directive(csp, 'manifest-src')).toBe("manifest-src 'self'");
  });
});

describe('CSP: rutas estrictas', () => {
  it('cubre el panel y las páginas con datos personales o de pago', () => {
    for (const r of ['/admin', '/admin/pedidos', '/checkout', '/mis-pedidos', '/auth/login', '/seguimiento', '/pago/exitoso', '/perfil']) {
      expect(isStrictRoute(r)).toBe(true);
    }
  });

  it('deja el catálogo público fuera (sigue estático y cacheable)', () => {
    for (const r of ['/', '/productos', '/productos/ojotas-nike', '/faq', '/ubicacion', '/contacto', '/politicas', '/pagos-info']) {
      expect(isStrictRoute(r)).toBe(false);
    }
    expect(STRICT_ROUTES).toContain('/checkout');
  });
});

describe('CSP: headers por página', () => {
  const base = { nonce: 'N1' };

  it('ruta estricta en report-only: no bloquea, avisa, y expone la política para el nonce', () => {
    const r = buildCspHeaders({ ...base, strictRoute: true, strictMode: 'report-only', ttMode: 'off' });
    expect(r.requestPolicy).toContain("'nonce-N1'");
    expect(r.headers).toHaveLength(1);
    expect(r.headers[0].name).toBe('Content-Security-Policy-Report-Only');
    expect(r.headers[0].value).toContain('report-uri /api/csp-report');
  });

  it('ruta estricta en enforce: se aplica de verdad', () => {
    const r = buildCspHeaders({ ...base, strictRoute: true, strictMode: 'enforce', ttMode: 'off' });
    expect(r.headers.map((h: { name: string }) => h.name)).toEqual(['Content-Security-Policy']);
    expect(r.headers[0].value).not.toContain('report-uri');
  });

  it('ruta pública: sin política estricta ni nonce (no obliga a renderizar en cada pedido)', () => {
    const r = buildCspHeaders({ nonce: '', strictRoute: false, strictMode: 'enforce', ttMode: 'off' });
    expect(r.requestPolicy).toBeNull();
    expect(r.headers).toEqual([]);
  });

  it('Trusted Types en report-only se agrega como aviso, también en rutas públicas', () => {
    const r = buildCspHeaders({ nonce: '', strictRoute: false, strictMode: 'enforce', ttMode: 'report-only' });
    expect(r.headers).toHaveLength(1);
    expect(r.headers[0].name).toBe('Content-Security-Policy-Report-Only');
    expect(r.headers[0].value).toContain("require-trusted-types-for 'script'");
  });

  it('Trusted Types en enforce va en el header que bloquea', () => {
    const r = buildCspHeaders({ nonce: '', strictRoute: false, strictMode: 'off', ttMode: 'enforce' });
    expect(r.headers[0]).toEqual({ name: 'Content-Security-Policy', value: "require-trusted-types-for 'script'" });
  });

  it('en modo off no se manda ningún header', () => {
    const r = buildCspHeaders({ ...base, strictRoute: true, strictMode: 'off', ttMode: 'off' });
    expect(r.requestPolicy).toBeNull();
    expect(r.headers).toEqual([]);
  });
});

describe('CSP: imágenes del dominio hermano (con/sin www)', () => {
  const original = process.env.NEXT_PUBLIC_APP_URL;
  afterEach(() => { process.env.NEXT_PUBLIC_APP_URL = original; });

  it('habilita las dos variantes (con y sin www), sin importar cuál esté en NEXT_PUBLIC_APP_URL', () => {
    for (const url of ['https://www.tienda.test', 'https://tienda.test']) {
      process.env.NEXT_PUBLIC_APP_URL = url;
      const img = storefrontCsp().split('; ').find((d: string) => d.startsWith('img-src '))!;
      expect(img).toContain(' https://tienda.test ');
      expect(img).toContain(' https://www.tienda.test ');
    }
  });

  it('sin URL válida no agrega nada ni deja espacios dobles', () => {
    process.env.NEXT_PUBLIC_APP_URL = '';
    expect(storefrontCsp()).toContain("img-src 'self' data: blob: https://*.supabase.co");
  });
});

describe('CSP: sonda de unsafe-eval en la tienda pública', () => {
  it('la política real de la tienda NO cambió: sigue permitiendo eval e inline', () => {
    const script = directive(storefrontCsp(), 'script-src');
    expect(script).toContain("'unsafe-eval'");
    expect(script).toContain("'unsafe-inline'");
  });

  it('la sonda es la misma script-src pero sin unsafe-eval (y sin otras directivas)', () => {
    const probe = storefrontProbePolicy();
    expect(probe.startsWith('script-src ')).toBe(true);
    expect(probe).not.toContain("'unsafe-eval'");
    expect(probe).toContain("'unsafe-inline'");
    for (const host of ['https://sdk.mercadopago.com', 'https://embed.tawk.to', 'https://www.clarity.ms']) {
      expect(probe).toContain(host);
    }
    expect(probe).not.toContain('upgrade-insecure-requests');
    expect(probe).not.toContain(';');
  });

  it('en página pública con sonda: solo report-only, con report-uri, sin bloquear', () => {
    const r = buildCspHeaders({ nonce: '', strictRoute: false, strictMode: 'enforce', ttMode: 'off', storeProbe: true });
    expect(r.requestPolicy).toBeNull();
    expect(r.headers).toHaveLength(1);
    expect(r.headers[0].name).toBe('Content-Security-Policy-Report-Only');
    expect(r.headers[0].value).toContain(storefrontProbePolicy());
    expect(r.headers[0].value).toContain('report-uri /api/csp-report');
  });

  it('se combina con Trusted Types en un solo header de aviso', () => {
    const r = buildCspHeaders({ nonce: '', strictRoute: false, strictMode: 'off', ttMode: 'report-only', storeProbe: true });
    expect(r.headers).toHaveLength(1);
    expect(r.headers[0].value).toContain("require-trusted-types-for 'script'");
    expect(r.headers[0].value).toContain(storefrontProbePolicy());
  });

  it('sin sonda (default) no se agrega nada; en rutas estrictas nunca se agrega', () => {
    expect(buildCspHeaders({ nonce: '', strictRoute: false, strictMode: 'off', ttMode: 'off' }).headers).toEqual([]);
    const strict = buildCspHeaders({ nonce: 'N', strictRoute: true, strictMode: 'report-only', ttMode: 'off', storeProbe: true });
    expect(strict.headers).toHaveLength(1);
    expect(strict.headers[0].value).not.toContain(storefrontProbePolicy());
  });
});