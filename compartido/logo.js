// Dónde está la imagen del logo de un negocio, para la vista previa de los links y los mensajes de WhatsApp.
import { createHash } from 'node:crypto';

export function origenDe(negocio) {
  const dato = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(negocio?.logo ?? '');
  if (dato) return { tipo: 'imagen', datos: Buffer.from(dato[2], 'base64') };
  if (negocio?.logoSvg && negocio.logo !== '') return { tipo: 'svg', datos: negocio.logoSvg };
  return null;
}

export const tieneLogo = (negocio) => origenDe(negocio) !== null;

// Cambia cuando cambia el logo o los colores: va en la dirección para que nadie muestre una imagen vieja.
export function versionDe(negocio) {
  const origen = origenDe(negocio);
  if (!origen) return null;
  return createHash('sha1')
    .update(origen.tipo === 'svg' ? origen.datos : origen.datos.toString('base64'))
    .update(JSON.stringify(negocio.colores ?? {}))
    .digest('hex')
    .slice(0, 10);
}

// forma: cuadrado (vista previa de los links), mini (miniatura de WhatsApp Web) o banner (encabezado de los mensajes de Meta).
export function direccionDeLogo(base, negocio, forma = 'cuadrado') {
  const version = versionDe(negocio);
  if (!version || !base) return null;
  return `${base.replace(/\/$/, '')}/api/logo/${negocio.id}/${forma}.jpg?v=${version}`;
}
