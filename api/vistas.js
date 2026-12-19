// Lo que ven WhatsApp y las demás apps cuando arman la vista previa de un link: el nombre y el logo de cada negocio.
// La web es una sola página para todos, así que los robots de vista previa llegan acá (ver vercel.json).
import { direccionDeLogo, versionDe } from '../compartido/logo.js';
import { mapaDe } from '../compartido/mensajes.js';
import { ID_VALIDO } from '../compartido/negocio.js';
import { FORMAS, formaDe, imagenDe } from './imagenes.js';

export const ROBOTS = /WhatsApp|facebookexternalhit|Facebot|TelegramBot|Twitterbot|Slackbot|Discordbot|LinkedInBot|SkypeUriPreview|Pinterest/i;

const escapar = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const GENERAL = {
  titulo: 'Sa-Turno: turnos online para tu negocio',
  descripcion: 'Tus clientes reservan desde un link y vos ves la agenda, los clientes y la caja en un solo panel.'
};

export function crearVistas({ db, direccion }) {
  async function negocioDe(id) {
    if (!ID_VALIDO.test(String(id ?? ''))) return null;
    const snap = await db.collection('negocios').doc(id).get();
    return snap.exists ? { id: snap.id, ...snap.data() } : null;
  }

  // Devuelve { estado, imagen, cache }. Con la versión al día, la imagen se guarda para siempre: cambia la dirección, no el archivo.
  async function logo(negocioId, archivo, pedida) {
    const forma = formaDe(archivo);
    const negocio = forma ? await negocioDe(negocioId) : null;
    const imagen = negocio ? await imagenDe(negocio, forma) : null;
    if (!imagen) return { estado: 404 };
    const alDia = pedida && pedida === versionDe(negocio);
    return { estado: 200, imagen, cache: alDia ? 'public, max-age=86400, s-maxage=31536000, immutable' : 'public, max-age=300, s-maxage=300' };
  }

  async function mapa(negocioId) {
    const negocio = await negocioDe(negocioId);
    if (!negocio) return null;
    return negocio.direccion?.trim() ? mapaDe(negocio.direccion.trim()) : `${direccion().replace(/\/$/, '')}/${negocio.id}`;
  }

  // que: 'negocio', 'turno' o 'mapa'. ruta: la dirección pedida, con su consulta.
  async function vista(negocioId, que, ruta) {
    const base = direccion().replace(/\/$/, '');
    const negocio = await negocioDe(negocioId);
    const imagen = negocio && direccionDeLogo(base, negocio, 'cuadrado');
    const nombre = negocio?.nombre ?? '';
    const datos = !negocio
      ? GENERAL
      : que === 'turno'
        ? { titulo: `Tu turno en ${nombre}`, descripcion: 'Miralo, cambialo o cancelalo desde acá.' }
        : que === 'mapa'
          ? { titulo: `Cómo llegar a ${nombre}`, descripcion: negocio.direccion?.trim() || `Sacá tu turno en ${nombre}.` }
          : { titulo: nombre, descripcion: negocio.descripcion?.trim() || `Sacá tu turno online en ${nombre}.` };
    const foto = imagen
      ? { url: imagen, ancho: FORMAS.cuadrado.ancho, alto: FORMAS.cuadrado.alto, tarjeta: 'summary' }
      : { url: `${base}/og.png`, ancho: 1200, alto: 630, tarjeta: 'summary_large_image' };
    const url = `${base}${ruta}`;
    const etiquetas = [
      ['og:type', 'website'],
      ['og:site_name', negocio ? nombre : 'Sa-Turno'],
      ['og:title', datos.titulo],
      ['og:description', datos.descripcion],
      ['og:url', url],
      ['og:image', foto.url],
      ['og:image:type', 'image/jpeg'],
      ['og:image:width', foto.ancho],
      ['og:image:height', foto.alto]
    ];
    return `<!doctype html>
<html lang="es-AR">
<head>
<meta charset="utf-8">
<title>${escapar(datos.titulo)}</title>
<meta name="description" content="${escapar(datos.descripcion)}">
${que === 'negocio' ? '' : '<meta name="robots" content="noindex">\n'}${etiquetas.map(([clave, valor]) => `<meta property="${clave}" content="${escapar(valor)}">`).join('\n')}
<meta name="twitter:card" content="${foto.tarjeta}">
</head>
<body><p><a href="${escapar(url)}">${escapar(datos.titulo)}</a></p></body>
</html>
`;
  }

  return { logo, mapa, vista };
}
