import { bankSchema, contactSchema, locationSchema, SITE_SETTING_SCHEMAS } from '@/lib/adminSettings';

describe('adminSettings: validación del panel', () => {
  it('banco: acepta CBU de 22 dígitos (con espacios) y lo normaliza', () => {
    const r = bankSchema.parse({ cbu: '0140 0000 0000 0000 0000 00', cuit: '20-12345678-3', alias: 'mi.tienda.mp' });
    expect(r.cbu).toBe('0140000000000000000000');
    expect(r.cuit).toBe('20123456783');
  });

  it('banco: rechaza CBU corto, alias inválido y campos que no existen', () => {
    expect(bankSchema.safeParse({ cbu: '123' }).success).toBe(false);
    expect(bankSchema.safeParse({ alias: 'a b' }).success).toBe(false);
    expect(bankSchema.safeParse({ id: 'otra-fila' }).success).toBe(false);
    expect(bankSchema.safeParse({ updated_at: 'x' }).success).toBe(false);
  });

  it('vacío se guarda como null', () => {
    expect(bankSchema.parse({ banco: '   ' }).banco).toBeNull();
  });

  it('contacto: email, whatsapp y redes', () => {
    expect(contactSchema.safeParse({ email: 'no-es-email' }).success).toBe(false);
    expect(contactSchema.parse({ whatsapp: '+54 9 11 1234-5678' }).whatsapp).toBe('5491112345678');
    expect(contactSchema.safeParse({ tiktok: 'javascript:alert(1)' }).success).toBe(false);
    expect(contactSchema.safeParse({ facebook: 'http://facebook.com/x' }).success).toBe(false);
    expect(contactSchema.safeParse({ direccion: '<script>x</script>' }).success).toBe(false);
  });

  it('ubicación: el mapa solo puede ser embed de Google Maps y los videos de YouTube', () => {
    const ok = 'https://www.google.com/maps/embed?pb=!1m18';
    expect(locationSchema.safeParse({ mapa_iframe_url: ok }).success).toBe(true);
    expect(locationSchema.safeParse({ mapa_iframe_url: 'https://evil.com/maps/embed?x' }).success).toBe(false);
    expect(locationSchema.safeParse({ mapa_iframe_url: '<iframe src="x">' }).success).toBe(false);
    // Pegar el código completo de Google Maps, o la URL con restos de la etiqueta, extrae solo la URL
    const embed = 'https://www.google.com/maps/embed?pb=!1m18!2sL%26L%20IMPORTADOS!5e1';
    const conRestos = embed + '" width="600" height="450" style="border:0;" allowfullscreen="" loading="lazy';
    expect(locationSchema.parse({ mapa_iframe_url: conRestos }).mapa_iframe_url).toBe(embed);
    expect(locationSchema.parse({ mapa_iframe_url: `<iframe src="${embed}" width="600"></iframe>` }).mapa_iframe_url).toBe(embed);
    expect(locationSchema.safeParse({ mapa_iframe_url: '<iframe src="https://evil.com/x"></iframe>' }).success).toBe(false);
    expect(locationSchema.safeParse({ video1_url: 'https://youtu.be/abc123' }).success).toBe(true);
    expect(locationSchema.safeParse({ video1_url: 'https://vimeo.com/1' }).success).toBe(false);
  });

  it('site_settings: solo claves conocidas y valores válidos', () => {
    expect(SITE_SETTING_SCHEMAS['clave_inventada']).toBeUndefined();
    expect(SITE_SETTING_SCHEMAS.mantenimiento.safeParse('talvez').success).toBe(false);
    expect(SITE_SETTING_SCHEMAS.retencion_horas_transferencia.safeParse('0').success).toBe(false);
    expect(SITE_SETTING_SCHEMAS.retencion_horas_transferencia.safeParse('48').success).toBe(true);
  });
});