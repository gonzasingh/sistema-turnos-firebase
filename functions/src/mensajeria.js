import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { db, APP_URL, META_GRAPH_VERSION, META_TOKEN } from './base.js';
import { ahoraEn } from '../compartido/fechas.js';
import {
  REINTENTOS,
  armarMensaje,
  linkReservas,
  linkTurno,
  plantillaDe,
  proximaEspera,
  recordatoriosPara,
  respuestaAutomatica
} from '../compartido/mensajes.js';

const VENTANA_MS = 23.5 * 3600000;

export function viaDe(negocio) {
  const via = negocio.whatsapp?.via;
  return via === 'meta' || via === 'web' ? via : null;
}

export function linksDe(negocio, turnoId, token, telefono) {
  const base = APP_URL.value();
  return {
    link: linkTurno(base, negocio.id, turnoId, token),
    linkReservas: linkReservas(base, negocio.id, telefono)
  };
}

export function documentoMensaje({ negocio, turno, turnoId, tipo, enviarEn }) {
  const via = viaDe(negocio);
  if (!via) return null;
  const { link, linkReservas: reservas } = linksDe(negocio, turnoId, turno.token, turno.clienteId);
  const hoy = ahoraEn(negocio.zonaHoraria).fecha;
  const { texto, parametros } = armarMensaje(tipo, { negocio, turno, link, linkReservas: reservas, hoy });
  const plantilla = plantillaDe(tipo);
  return {
    turnoId,
    tipo,
    via,
    telefono: turno.clienteId,
    nombre: turno.cliente.nombre,
    texto,
    plantilla: plantilla ? { nombre: plantilla.nombre, idioma: negocio.whatsapp?.idioma ?? 'es_AR', parametros } : null,
    estado: 'pendiente',
    intentos: 0,
    enviarEn: Timestamp.fromDate(enviarEn),
    proximoIntento: Timestamp.fromDate(enviarEn),
    vence: turno.inicio,
    creado: FieldValue.serverTimestamp(),
    error: null,
    enviadoEn: null,
    idExterno: null
  };
}

export function encolarAvisos(tx, { negocio, turno, turnoId, tipoInicial }) {
  const col = db.collection(`negocios/${negocio.id}/mensajes`);
  const ahora = new Date();
  const lista = [{ tipo: tipoInicial, enviarEn: ahora }];
  if (tipoInicial !== 'cancelacion') lista.push(...recordatoriosPara(turno.inicio.toDate(), ahora));
  for (const { tipo, enviarEn } of lista) {
    const doc = documentoMensaje({ negocio, turno, turnoId, tipo, enviarEn });
    if (doc) tx.create(col.doc(), doc);
  }
}

export async function cancelarPendientes(tx, negocioId, turnoId) {
  const snap = await tx.get(
    db.collection(`negocios/${negocioId}/mensajes`).where('turnoId', '==', turnoId).where('estado', '==', 'pendiente')
  );
  return () => snap.docs.forEach((d) => tx.update(d.ref, { estado: 'cancelado' }));
}

async function tomar(ref) {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().estado !== 'pendiente') return null;
    tx.update(ref, { estado: 'enviando', tomadoEn: FieldValue.serverTimestamp() });
    return snap.data();
  });
}

async function dentroDeVentana(negocioId, telefono) {
  const snap = await db.doc(`negocios/${negocioId}/conversaciones/${telefono}`).get();
  const ultimo = snap.exists ? snap.data().ultimoEntrante?.toMillis() : 0;
  return Boolean(ultimo) && Date.now() - ultimo < VENTANA_MS;
}

async function llamarMeta(phoneNumberId, cuerpo) {
  const url = `https://graph.facebook.com/${META_GRAPH_VERSION.value()}/${phoneNumberId}/messages`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${META_TOKEN.value()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...cuerpo })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = json.error ?? {};
    throw new Error(`${e.code ?? res.status}: ${e.error_data?.details ?? e.message ?? 'Error de Meta'}`);
  }
  return json.messages?.[0]?.id ?? null;
}

async function enviarPorMeta(negocio, msj) {
  const phoneNumberId = negocio.whatsapp?.phoneNumberId;
  if (!phoneNumberId) throw new Error('El negocio no tiene phoneNumberId de Meta configurado');
  const abierta = await dentroDeVentana(negocio.id, msj.telefono);
  if (abierta || !msj.plantilla) {
    if (!abierta) throw new Error('La ventana de 24 h está cerrada y este mensaje no tiene plantilla');
    const id = await llamarMeta(phoneNumberId, { to: msj.telefono, type: 'text', text: { body: msj.texto, preview_url: true } });
    return { id, modo: 'texto' };
  }
  const id = await llamarMeta(phoneNumberId, {
    to: msj.telefono,
    type: 'template',
    template: {
      name: msj.plantilla.nombre,
      language: { code: msj.plantilla.idioma },
      components: [
        { type: 'body', parameters: msj.plantilla.parametros.map((t) => ({ type: 'text', text: String(t).replace(/\s+/g, ' ') })) }
      ]
    }
  });
  return { id, modo: 'plantilla' };
}

export async function falloDeEnvio(ref, intentosPrevios, error) {
  const intentos = intentosPrevios + 1;
  if (intentos > REINTENTOS) {
    await ref.update({ estado: 'fallido', intentos, error, falloEn: FieldValue.serverTimestamp() });
    return;
  }
  const espera = proximaEspera(intentos) * 60000;
  await ref.update({
    estado: 'pendiente',
    intentos,
    error,
    proximoIntento: Timestamp.fromMillis(Date.now() + espera)
  });
}

export async function procesarMensaje(ref, negocio) {
  const msj = await tomar(ref);
  if (!msj) return;
  if (msj.via !== 'meta') {
    await ref.update({ estado: 'pendiente' });
    return;
  }
  if (msj.tipo !== 'cancelacion' && msj.tipo !== 'respuesta' && msj.vence && msj.vence.toMillis() < Date.now()) {
    await ref.update({ estado: 'vencido' });
    return;
  }
  try {
    const { id, modo } = await enviarPorMeta(negocio, msj);
    await ref.update({ estado: 'enviado', enviadoEn: FieldValue.serverTimestamp(), idExterno: id, modo, error: null });
    if (id) await db.doc(`envios/${id}`).set({ ruta: ref.path, creado: FieldValue.serverTimestamp() });
  } catch (e) {
    await falloDeEnvio(ref, msj.intentos ?? 0, String(e.message ?? e).slice(0, 300));
  }
}

export async function registrarEntrante(negocio, telefono, nombre, textoRecibido) {
  const ref = db.doc(`negocios/${negocio.id}/conversaciones/${telefono}`);
  const snap = await ref.get();
  const previo = snap.exists ? snap.data() : {};
  await ref.set(
    {
      telefono,
      nombre: nombre ?? previo.nombre ?? null,
      ultimoEntrante: FieldValue.serverTimestamp(),
      ultimoTexto: String(textoRecibido ?? '').slice(0, 300)
    },
    { merge: true }
  );
  const ultimaRespuesta = previo.ultimaRespuesta?.toMillis() ?? 0;
  if (Date.now() - ultimaRespuesta < 6 * 3600000) return;

  const ahora = ahoraEn(negocio.zonaHoraria);
  const turnos = await db
    .collection(`negocios/${negocio.id}/turnos`)
    .where('clienteId', '==', telefono)
    .where('estado', '==', 'confirmado')
    .get();
  const proximo = turnos.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((t) => t.fecha > ahora.fecha || (t.fecha === ahora.fecha && t.hora > ahora.min))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora - b.hora)[0];

  const { linkReservas: reservas } = linksDe(negocio, '', '', telefono);
  const cuerpo = respuestaAutomatica({
    negocio,
    nombre: nombre ?? previo.nombre,
    linkReservas: reservas,
    proximo: proximo ? { ...proximo, link: linksDe(negocio, proximo.id, proximo.token).link } : null
  });
  await db.collection(`negocios/${negocio.id}/mensajes`).add({
    turnoId: proximo?.id ?? null,
    tipo: 'respuesta',
    via: viaDe(negocio) ?? 'meta',
    telefono,
    nombre: nombre ?? previo.nombre ?? null,
    texto: cuerpo,
    plantilla: null,
    estado: 'pendiente',
    intentos: 0,
    enviarEn: Timestamp.now(),
    proximoIntento: Timestamp.now(),
    vence: null,
    creado: FieldValue.serverTimestamp(),
    error: null,
    enviadoEn: null,
    idExterno: null
  });
  await ref.set({ ultimaRespuesta: FieldValue.serverTimestamp() }, { merge: true });
}
