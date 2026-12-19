// Lo que ven WhatsApp y las demás apps cuando arman la vista previa de un link: el nombre y el logo de cada negocio.
// La web es una sola página para todos, así que los robots de vista previa llegan acá (ver vercel.json).
import { direccionDeLogo, versionDe } from '../compartido/logo.js';
import { abreAppDeMapas, mapaDe, mapaEnAndroid } from '../compartido/mensajes.js';
import { ID_VALIDO } from '../compartido/negocio.js';
import { FORMAS, formaDe, imagenDe } from './imagenes.js';

export const ROBOTS = /WhatsApp|facebookexternalhit|Facebot|TelegramBot|Twitterbot|Slackbot|Discordbot|LinkedInBot|SkypeUriPreview|Pinterest/i;

const escapar = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const claro = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55;
};

// En Android el link del mensaje abre una pestaña de Chrome adentro de WhatsApp, que no pasa sola a la app de Google Maps
// (y si pasa por la web de Google, la app se abre sin la dirección). Esta página abre la app directo, con un botón de respaldo.
function paginaDeMapa(negocio, logo) {
  const direccion = negocio.direccion.trim();
  const app = mapaEnAndroid(direccion);
  const marca = /^#[0-9a-f]{6}$/i.test(negocio.colores?.marca ?? '') ? negocio.colores.marca : '#6750A4';
  const oscuro = negocio.colores?.tema === 'oscuro';
  return `<!doctype html>
<html lang="es-AR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="theme-color" content="${oscuro ? '#141318' : '#fdfbff'}">
<title>Cómo llegar a ${escapar(negocio.nombre)}</title>
<style>
:root { --marca: ${marca}; --sobre-marca: ${claro(marca) ? '#1b1b1f' : '#ffffff'}; --fondo: ${oscuro ? '#141318' : '#fdfbff'}; --texto: ${oscuro ? '#e6e1e6' : '#1b1b1f'}; --suave: ${oscuro ? '#cac4cf' : '#49454e'}; color-scheme: ${oscuro ? 'dark' : 'light'}; }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 24px; background: var(--fondo); color: var(--texto); font: 16px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; -webkit-font-smoothing: antialiased; }
main { width: 100%; max-width: 360px; display: grid; justify-items: center; text-align: center; }
img { width: 88px; height: 88px; border-radius: 24px; object-fit: cover; margin-bottom: 20px; }
h1 { margin: 0; font-size: 22px; line-height: 1.25; font-weight: 600; text-wrap: balance; }
p { margin: 6px 0 28px; color: var(--suave); text-wrap: pretty; }
a { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 52px; border-radius: 999px; text-decoration: none; font-weight: 600; -webkit-tap-highlight-color: transparent; transition: transform 160ms cubic-bezier(0.23, 1, 0.32, 1); }
a:active { transform: scale(0.97); }
.app { background: var(--marca); color: var(--sobre-marca); }
.web { margin-top: 8px; color: var(--marca); color: color-mix(in srgb, var(--marca) 55%, var(--texto)); }
@media (prefers-reduced-motion: reduce) { a { transition: none; } a:active { transform: none; } }
</style>
</head>
<body>
<main>
${logo ? `<img src="${escapar(logo)}" alt="" width="88" height="88">
` : ''}<h1>${escapar(negocio.nombre)}</h1>
<p>${escapar(direccion)}</p>
<a class="app" href="${escapar(app)}">Abrir en Google Maps</a>
<a class="web" href="${escapar(mapaDe(direccion))}">Verlo en el navegador</a>
</main>
<script>location.replace(${JSON.stringify(app).replace(/</g, '\\u003c')});</script>
</body>
</html>
`;
}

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

  // Devuelve { ir } para redirigir o { html } para Android, o null si el negocio no existe.
  async function mapa(negocioId, agente = '') {
    const negocio = await negocioDe(negocioId);
    if (!negocio) return null;
    const base = direccion().replace(/\/$/, '');
    if (!negocio.direccion?.trim()) return { ir: `${base}/${negocio.id}` };
    if (abreAppDeMapas(agente)) return { html: paginaDeMapa(negocio, direccionDeLogo(base, negocio, 'mini')) };
    return { ir: mapaDe(negocio.direccion.trim()) };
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
