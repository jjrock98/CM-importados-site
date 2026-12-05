import type { NextRequest } from 'next/server';
import { secretsMatch } from '@/lib/secureCompare';

/**
 * Autorización de las rutas que llaman los crons (Vercel Schedules, cron-job.org).
 *
 *  · Recomendado: header `Authorization: Bearer <secreto>`. No queda en logs
 *    de acceso, historial, capturas de pantalla ni cabeceras Referer.
 *    Acepta CRON_SECRET (lo manda solo Vercel) o REVALIDATE_SECRET_TOKEN.
 *  · Compatibilidad: `?secret=<REVALIDATE_SECRET_TOKEN>` en la URL. Un secreto
 *    en la URL se filtra fácil, por eso se puede apagar con
 *    CRON_ALLOW_QUERY_SECRET=false una vez que los jobs externos (cron-job.org)
 *    pasaron a mandar el header (ver CRON_SETUP.md).
 * Todas las comparaciones son en tiempo constante (secretsMatch).
 */
export function isAuthorizedCron(req: NextRequest): boolean {
  const auth   = req.headers.get('authorization');
  const bearer = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null;

  if (secretsMatch(bearer, process.env.CRON_SECRET)) return true;
  if (secretsMatch(bearer, process.env.REVALIDATE_SECRET_TOKEN)) return true;

  if (process.env.CRON_ALLOW_QUERY_SECRET !== 'false') {
    return secretsMatch(req.nextUrl.searchParams.get('secret'), process.env.REVALIDATE_SECRET_TOKEN);
  }
  return false;
}