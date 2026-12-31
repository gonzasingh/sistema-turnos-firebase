// Qué se contesta cuando alguien le escribe al número de Meta de un negocio.
import { ahoraEn } from '../compartido/fechas.js';
import { enviaAviso, respuestaAutomatica } from '../compartido/mensajes.js';

const SEIS_HORAS = 6 * 3600000;

export function crearEntrantes({ db, FieldValue, meta, agente, linksDe, ahora = Date.now }) {
  // Sin el asistente: la respuesta automática con el link, como mucho una vez cada 6 h.
  async function respuestaSinAsistente(negocio, telefono, nombre) {
    if (!enviaAviso(negocio, 'respuesta')) return null;
    const ref = db.doc(`negocios/${negocio.id}/conversaciones/${telefono}`);
    const previo = (await ref.get()).data() ?? {};
    if (ahora() - (previo.ultimaRespuesta?.toMillis?.() ?? 0) < SEIS_HORAS) return null;
    const hoy = ahoraEn(negocio.zonaHoraria, new Date(ahora()));
    const turnos = await db.collection(`negocios/${negocio.id}/turnos`).where('clienteId', '==', telefono).where('estado', '==', 'confirmado').get();
    const proximo = turnos.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((t) => t.fecha > hoy.fecha || (t.fecha === hoy.fecha && t.hora > hoy.min))
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora - b.hora)[0];
    await ref.set({ ultimaRespuesta: FieldValue.serverTimestamp() }, { merge: true });
    return respuestaAutomatica({
      negocio,
      nombre: nombre || previo.nombre,
      linkReservas: linksDe(negocio, '', '', telefono).linkReservas,
      proximo: proximo ? { ...proximo, link: linksDe(negocio, proximo.id, proximo.token).link } : null
    });
  }

  return async function atenderEntrante(negocio, { telefono, destino, nombre, texto, adjunto }) {
    const r = await agente.atender({ negocioId: negocio.id, telefono, nombre, texto, adjunto });
    if (r.ignorado) return `${negocio.id} no le contesta a ese contacto`;
    let mensajes = r.mensajes;
    if (r.apagado) {
      const respuesta = await respuestaSinAsistente(negocio, telefono, nombre);
      mensajes = respuesta ? [{ texto: respuesta }] : [];
      if (respuesta && r.registrar) await agente.anotarRespuesta(negocio.id, telefono, respuesta);
    }
    for (const m of mensajes) await meta.enviarTexto(negocio, destino, m.texto);
    // La confirmación o el aviso de lo que hizo el asistente sale después de su respuesta.
    await meta.despachar(negocio, { telefono });
    if (r.avisoEquipo) await meta.despachar(negocio, { telefono: r.avisoEquipo });
    if (r.error) return `El asistente de ${negocio.id} falló: ${r.error}`;
    if (mensajes.length) return `Respondió en ${negocio.id}`;
    return r.silencio && !r.apagado ? `Esa charla de ${negocio.id} la atiende una persona` : `${negocio.id} no tiene respuesta automática`;
  };
}
