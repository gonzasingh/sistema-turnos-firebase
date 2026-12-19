// Lo que llega por WhatsApp Web, en limpio para el asistente.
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
