import { createHash } from 'node:crypto';
import { ID_VALIDO } from '../compartido/negocio.js';
import { iconoDe } from './imagenes.js';

const ICONO = /^icono-(192|512)(-recortable)?\.png$/;

const versionDe = (n) =>
  createHash('sha1')
    .update(JSON.stringify([n.logo ?? null, n.logoSvg ?? null, n.colores ?? null]))
    .digest('hex')
    .slice(0, 10);

function manifiestoDe(negocio) {
  const panel = `/${negocio.id}/panel`;
  const version = versionDe(negocio);
  const oscuro = negocio.colores?.tema === 'oscuro';
  const icono = (lado, recortable) => ({
    src: `/api/app/${negocio.id}/icono-${lado}${recortable ? '-recortable' : ''}.png?v=${version}`,
    sizes: `${lado}x${lado}`,
    type: 'image/png',
    purpose: recortable ? 'maskable' : 'any'
  });
  return {
    id: panel,
    name: negocio.nombre,
    short_name: negocio.nombre,
    description: `La agenda, los clientes y la caja de ${negocio.nombre}`,
    lang: 'es-AR',
    start_url: panel,
    scope: panel,
    display: 'standalone',
    background_color: oscuro ? '#0b0b0d' : '#f2f3f5',
    theme_color: oscuro ? '#0b0b0d' : '#f2f3f5',
    icons: [icono(192), icono(512), icono(192, true), icono(512, true)],
    shortcuts: [
      { name: 'Agenda', url: `${panel}/agenda` },
      { name: 'Clientes', url: `${panel}/clientes` }
    ]
  };
}

export function crearInstalable({ db }) {
  return async function pedir(negocioId, archivo, pedida) {
    const [, lado, recortable] = ICONO.exec(String(archivo ?? '')) ?? [];
    if ((archivo !== 'manifiesto.json' && !lado) || !ID_VALIDO.test(String(negocioId ?? ''))) return null;
    const snap = await db.collection('negocios').doc(negocioId).get();
    if (!snap.exists) return null;
    const negocio = { id: snap.id, ...snap.data() };
    if (!lado) return { tipo: 'application/manifest+json', cuerpo: JSON.stringify(manifiestoDe(negocio)), cache: 'public, max-age=300' };
    const alDia = pedida === versionDe(negocio);
    return {
      tipo: 'image/png',
      cuerpo: await iconoDe(negocio, Number(lado), { recortable: Boolean(recortable) }),
      cache: alDia ? 'public, max-age=86400, s-maxage=31536000, immutable' : 'public, max-age=3600, s-maxage=300'
    };
  };
}
