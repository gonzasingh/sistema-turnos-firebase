// Lo que llega por WhatsApp Web, en limpio para el asistente.
import { direccionDeLogo } from '../../compartido/logo.js';
import { SIN_TEXTO } from '../../compartido/mensajes.js';

export const numeroDe = (jid) => (jid ?? '').split('@')[0].split(':')[0];

// De quién es el chat. WhatsApp a veces manda un identificador (@lid) y el número aparte; en lo que escribe el dueño,
// ese número puede ser el suyo: entonces se busca el del cliente con buscarNumero(lid).
export async function telefonoDe(clave, propio, buscarNumero) {
  const jid = clave.remoteJid ?? '';
  if (jid.endsWith('@s.whatsapp.net')) return numeroDe(jid);
  if (!jid.endsWith('@lid')) return null;
  const alterno = numeroDe(clave.remoteJidAlt);
  if (alterno && !(clave.fromMe && alterno === propio)) return alterno;
  try {
    return numeroDe(await buscarNumero(jid)) || null;
  } catch {
    return null;
  }
}

const ENVOLTORIOS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'documentWithCaptionMessage'];

export function contenidoDe(mensaje) {
  let contenido = mensaje ?? {};
  for (let clave; (clave = ENVOLTORIOS.find((e) => contenido[e])); ) contenido = contenido[clave].message ?? {};
  return contenido;
}

export function textoDe(mensaje) {
  const c = contenidoDe(mensaje);
  return c.conversation ?? c.extendedTextMessage?.text ?? c.imageMessage?.caption ?? c.buttonsResponseMessage?.selectedDisplayText ?? '';
}

export function adjuntoDe(mensaje) {
  const c = contenidoDe(mensaje);
  if (c.imageMessage) return { tipo: 'imagen', mime: (c.imageMessage.mimetype ?? 'image/jpeg').split(';')[0], miniatura: c.imageMessage.jpegThumbnail };
  if (c.audioMessage) return { tipo: 'audio', mime: (c.audioMessage.mimetype ?? 'audio/ogg').split(';')[0] };
  return null;
}

// Lo que mandó el dueño, en palabras. Vacío si no es un mensaje (una reacción, un borrado).
export function resumenDe(mensaje) {
  const c = contenidoDe(mensaje);
  return textoDe(mensaje) || Object.entries(SIN_TEXTO).find(([tipo]) => c[`${tipo}Message`])?.[1] || '';
}

// Junta los mensajes seguidos de una misma persona ("hola" + "quería un turno") y los atiende juntos.
// Guarda también cada texto por separado, para la reserva por pasos de siempre.
export function crearAgrupador(espera, alCompletar) {
  const pendientes = new Map();
  return {
    sumar(clave, { texto, adjunto, ...resto }) {
      const previo = pendientes.get(clave);
      clearTimeout(previo?.reloj);
      const textos = [...(previo?.datos.textos ?? []), texto].filter(Boolean);
      const junto = { ...previo?.datos, ...resto, texto: textos.join('\n'), textos, adjunto: adjunto ?? previo?.datos.adjunto ?? null };
      const reloj = setTimeout(() => {
        pendientes.delete(clave);
        alCompletar(junto);
      }, espera);
      pendientes.set(clave, { datos: junto, reloj });
    }
  };
}

// Los mensajes de una misma persona se atienden de a uno y en orden, aunque alguno falle.
export function crearTurnos() {
  const enCurso = new Map();
  return (clave, tarea) => {
    const siguiente = (enCurso.get(clave) ?? Promise.resolve()).then(tarea);
    const cola = siguiente
      .catch(() => {})
      .finally(() => {
        if (enCurso.get(clave) === cola) enCurso.delete(clave);
      });
    enCurso.set(clave, cola);
    return siguiente;
  };
}

// La vista previa del link al turno con el nombre y el logo del negocio, en vez de la que WhatsApp arma leyendo la página.
// base es APP_URL: el logo lo sirve la API de Vercel. Si no responde, la vista previa sale sin imagen.
export function crearVistasPrevias({ base = '', pedir = fetch, maximo = 200 } = {}) {
  const guardadas = new Map();

  async function miniatura(url) {
    if (guardadas.has(url)) return guardadas.get(url);
    let jpeg = null;
    try {
      const r = await pedir(url, { signal: AbortSignal.timeout(4000) });
      const tipo = r.headers?.get?.('content-type') ?? '';
      if (r.ok && tipo.startsWith('image/jpeg')) {
        const datos = Buffer.from(await r.arrayBuffer());
        if (datos.length <= 100000) jpeg = datos;
      }
    } catch {
      jpeg = null;
    }
    if (jpeg) {
      if (guardadas.size >= maximo) guardadas.delete(guardadas.keys().next().value);
      guardadas.set(url, jpeg);
    }
    return jpeg;
  }

  return async function vistaPrevia(negocio, msj) {
    const url = msj.boton?.url;
    if (!url || !String(msj.texto ?? '').includes(url)) return undefined;
    const imagen = direccionDeLogo(base, negocio, 'mini');
    const jpeg = imagen ? await miniatura(imagen) : null;
    return {
      'canonical-url': url,
      'matched-text': url,
      title: negocio.nombre,
      description: msj.tipo === 'cancelacion' ? `Sacá otro turno en ${negocio.nombre}` : 'Miralo, cambialo o cancelalo desde acá',
      ...(jpeg ? { jpegThumbnail: jpeg } : {})
    };
  };
}
