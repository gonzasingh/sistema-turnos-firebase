// El logo de cada negocio en JPEG: para la vista previa de los links y para el encabezado de los mensajes de WhatsApp.
import sharp from 'sharp';
import { origenDe, tieneLogo } from '../compartido/logo.js';

export const FORMAS = {
  cuadrado: { ancho: 400, alto: 400 },
  mini: { ancho: 192, alto: 192 },
  banner: { ancho: 800, alto: 418 }
};

const aRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const aHex = (rgb) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
const mezclar = (a, b, cuanto) => aHex(aRgb(a).map((c, i) => c + (aRgb(b)[i] - c) * cuanto));

// Los mismos papeles que en la web, sin el esquema completo: el trazo es el color de la marca sobre el fondo del tema.
function paleta(negocio) {
  const marca = /^#[0-9a-f]{6}$/i.test(negocio.colores?.marca ?? '') ? negocio.colores.marca : '#6750A4';
  const fondo = negocio.colores?.tema === 'oscuro' ? '#141318' : '#fdfbff';
  return { trazo: marca, fondo, banda: mezclar(fondo, marca, negocio.colores?.tema === 'oscuro' ? 0.35 : 0.22) };
}

async function logoEn(negocio, lado, fondo, trazo) {
  const origen = origenDe(negocio);
  if (origen.tipo === 'svg') {
    const svg = origen.datos.replaceAll('currentColor', trazo).replace(/var\(--logo-fondo,\s*#[0-9a-f]+\)/gi, fondo);
    return sharp(Buffer.from(svg), { density: 600 }).resize(lado, lado, { fit: 'contain', background: fondo }).flatten({ background: fondo }).png().toBuffer();
  }
  return sharp(origen.datos).resize(lado, lado, { fit: 'contain', background: fondo }).flatten({ background: fondo }).png().toBuffer();
}

const redondeado = (lado, radio) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${lado}" height="${lado}"><rect width="${lado}" height="${lado}" rx="${radio}" ry="${radio}"/></svg>`);

// forma: cuadrado (vista previa), mini (miniatura de WhatsApp Web) o banner (encabezado del mensaje de Meta).
export async function imagenDe(negocio, forma) {
  const medida = FORMAS[forma];
  if (!medida || !tieneLogo(negocio)) return null;
  const { trazo, fondo, banda } = paleta(negocio);
  if (forma !== 'banner') {
    const lado = Math.round(medida.ancho * (origenDe(negocio).tipo === 'svg' ? 0.62 : 0.8));
    const logo = await logoEn(negocio, lado, fondo, trazo);
    return sharp({ create: { width: medida.ancho, height: medida.alto, channels: 3, background: fondo } })
      .composite([{ input: logo, gravity: 'center' }])
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
  }
  const placa = Math.round(medida.alto * 0.6);
  const interior = Math.round(placa * (origenDe(negocio).tipo === 'svg' ? 0.66 : 0.84));
  const logo = await logoEn(negocio, interior, fondo, trazo);
  const conPlaca = await sharp({ create: { width: placa, height: placa, channels: 4, background: fondo } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toBuffer();
  const recortada = await sharp(conPlaca)
    .composite([{ input: redondeado(placa, Math.round(placa * 0.24)), blend: 'dest-in' }])
    .png()
    .toBuffer();
  return sharp({ create: { width: medida.ancho, height: medida.alto, channels: 3, background: banda } })
    .composite([{ input: recortada, gravity: 'center' }])
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer();
}

// /api/logo/laesquina/cuadrado.jpg, /api/logo/laesquina/mini.jpg o /api/logo/laesquina/banner.jpg
export const formaDe = (archivo) => (/^(cuadrado|mini|banner)\.jpg$/.exec(String(archivo ?? '')) ?? [])[1] ?? null;
