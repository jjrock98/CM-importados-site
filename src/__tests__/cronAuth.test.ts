/**
 * @jest-environment node
 *
 * NextRequest necesita Request/Headers de Node; el entorno por defecto (jsdom) no los trae.
 */
import { NextRequest } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';

const req = (url: string, headers: Record<string, string> = {}) =>
  new NextRequest(`https://tienda.test${url}`, { headers });

describe('autorización de crons', () => {
  const env = process.env as Record<string, string | undefined>;
  const saved = { ...env };
  beforeEach(() => {
    env.CRON_SECRET = 'secreto-vercel-largo-1234567890';
    env.REVALIDATE_SECRET_TOKEN = 'secreto-externo-largo-0987654321';
    delete env.CRON_ALLOW_QUERY_SECRET;
  });
  afterAll(() => { Object.assign(env, saved); });

  it('acepta el header Bearer con cualquiera de los dos secretos', () => {
    expect(isAuthorizedCron(req('/api/cron/x', { authorization: `Bearer ${env.CRON_SECRET}` }))).toBe(true);
    expect(isAuthorizedCron(req('/api/cron/x', { authorization: `Bearer ${env.REVALIDATE_SECRET_TOKEN}` }))).toBe(true);
  });

  it('rechaza sin secreto, con secreto incorrecto o con otro esquema de autorización', () => {
    expect(isAuthorizedCron(req('/api/cron/x'))).toBe(false);
    expect(isAuthorizedCron(req('/api/cron/x', { authorization: 'Bearer equivocado' }))).toBe(false);
    expect(isAuthorizedCron(req('/api/cron/x', { authorization: `Basic ${env.CRON_SECRET}` }))).toBe(false);
  });

  it('el secreto en la URL sigue andando por compatibilidad…', () => {
    expect(isAuthorizedCron(req(`/api/cron/x?secret=${env.REVALIDATE_SECRET_TOKEN}`))).toBe(true);
  });

  it('…hasta que se apaga con CRON_ALLOW_QUERY_SECRET=false', () => {
    env.CRON_ALLOW_QUERY_SECRET = 'false';
    expect(isAuthorizedCron(req(`/api/cron/x?secret=${env.REVALIDATE_SECRET_TOKEN}`))).toBe(false);
    expect(isAuthorizedCron(req('/api/cron/x', { authorization: `Bearer ${env.CRON_SECRET}` }))).toBe(true);
  });

  it('sin secretos configurados no autoriza a nadie (ni con un Bearer vacío)', () => {
    delete env.CRON_SECRET; delete env.REVALIDATE_SECRET_TOKEN;
    expect(isAuthorizedCron(req('/api/cron/x', { authorization: 'Bearer ' }))).toBe(false);
    expect(isAuthorizedCron(req('/api/cron/x?secret='))).toBe(false);
  });
});