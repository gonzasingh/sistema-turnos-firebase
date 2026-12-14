import { createHmac, timingSafeEqual } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { onCall, onRequest, HttpsError } from 'firebase-functions/https';
import { onSchedule } from 'firebase-functions/scheduler';
import { onDocumentCreated } from 'firebase-functions/firestore';
import { logger } from 'firebase-functions';
import { db, esEquipo, leerNegocio, negocioPorNumeroMeta, texto, META_TOKEN, META_APP_SECRET, META_VERIFY_TOKEN } from './base.js';
import { procesarMensaje, registrarEntrante, falloDeEnvio } from './mensajeria.js';
import { ahoraEn, sumarDias } from '../compartido/fechas.js';
import { REINTENTOS } from '../compartido/mensajes.js';

export { reservar, verTurno, cambiarTurno, cancelarTurno } from './reservas.js';

const conMeta = { secrets: [META_TOKEN] };

export const alCrearMensaje = onDocumentCreated(
  { document: 'negocios/{negocioId}/mensajes/{mensajeId}', ...conMeta },
  async (event) => {
    const msj = event.data?.data();
    if (!msj || msj.via !== 'meta' || msj.estado !== 'pendiente') return;
    if (msj.enviarEn.toMillis() > Date.now() + 30000) return;
    const negocio = await leerNegocio(event.params.negocioId);
    await procesarMensaje(event.data.ref, negocio);
  }
);

export const enviarPendientes = onSchedule({ schedule: 'every 5 minutes', timeZone: 'America/Argentina/Buenos_Aires', ...conMeta }, async () => {
  const ahora = Timestamp.now();
  const trabados = await db
    .collectionGroup('mensajes')
    .where('estado', '==', 'enviando')
    .where('tomadoEn', '<', Timestamp.fromMillis(Date.now() - 10 * 60000))
    .limit(50)
    .get();
  await Promise.all(trabados.docs.map((d) => d.ref.update({ estado: 'pendiente' })));

  const snap = await db
    .collectionGroup('mensajes')
    .where('via', '==', 'meta')
    .where('estado', '==', 'pendiente')
    .where('proximoIntento', '<=', ahora)
    .orderBy('proximoIntento')
    .limit(200)
    .get();
  for (const doc of snap.docs) {
    const negocioId = doc.ref.parent.parent.id;
    try {
      await procesarMensaje(doc.ref, await leerNegocio(negocioId));
    } catch (e) {
      logger.error('No se pudo procesar', doc.ref.path, e);
    }
  }
});

export const limpiarOcupados = onSchedule({ schedule: '30 4 * * *', timeZone: 'America/Argentina/Buenos_Aires' }, async () => {
  const limite = sumarDias(ahoraEn('America/Argentina/Buenos_Aires').fecha, -2);
  let total = 0;
  for (;;) {
    const snap = await db.collectionGroup('ocupados').where('fecha', '<', limite).limit(400).get();
    if (snap.empty) break;
    const lote = db.batch();
    snap.docs.forEach((d) => lote.delete(d.ref));
    await lote.commit();
    total += snap.size;
  }
  logger.info(`Ocupados borrados: ${total}`);
});

export const reintentarMensaje = onCall({ cors: true, ...conMeta }, async (req) => {
  const negocioId = texto(req.data?.negocioId, 80, 'el negocio');
  if (!(await esEquipo(req.auth, negocioId))) throw new HttpsError('permission-denied', 'No tenés acceso a este negocio');
  const ref = db.doc(`negocios/${negocioId}/mensajes/${texto(req.data?.mensajeId, 60, 'el mensaje')}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', 'No encontramos ese mensaje');
  if (!['fallido', 'vencido', 'cancelado'].includes(snap.data().estado)) {
    throw new HttpsError('failed-precondition', 'Ese mensaje no está para reintentar');
  }
  await ref.update({ estado: 'pendiente', intentos: 0, error: null, proximoIntento: Timestamp.now(), vence: null, reintentadoEn: FieldValue.serverTimestamp() });
  if (snap.data().via === 'meta') await procesarMensaje(ref, await leerNegocio(negocioId));
  return { estado: (await ref.get()).data().estado };
});

function firmaValida(req) {
  const firma = req.get('x-hub-signature-256') ?? '';
  const esperada = 'sha256=' + createHmac('sha256', META_APP_SECRET.value()).update(req.rawBody).digest('hex');
  const a = Buffer.from(firma);
  const b = Buffer.from(esperada);
  return a.length === b.length && timingSafeEqual(a, b);
}

function textoDe(m) {
  return m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? `[${m.type}]`;
}

async function actualizarEstado(s) {
  const envio = await db.doc(`envios/${s.id}`).get();
  if (!envio.exists) return;
  const ref = db.doc(envio.data().ruta);
  if (s.status === 'failed') {
    const msj = (await ref.get()).data();
    const error = s.errors?.map((e) => `${e.code}: ${e.error_data?.details ?? e.title}`).join(' | ') ?? 'Meta no pudo entregarlo';
    if ((msj?.intentos ?? 0) >= REINTENTOS) await ref.update({ estado: 'fallido', error });
    else await falloDeEnvio(ref, msj?.intentos ?? 0, error);
    return;
  }
  if (s.status === 'delivered') await ref.update({ entregadoEn: FieldValue.serverTimestamp() });
  if (s.status === 'read') await ref.update({ leidoEn: FieldValue.serverTimestamp() });
}

export const webhookWhatsApp = onRequest({ secrets: [META_TOKEN, META_APP_SECRET, META_VERIFY_TOKEN] }, async (req, res) => {
  if (req.method === 'GET') {
    if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === META_VERIFY_TOKEN.value()) {
      res.status(200).send(req.query['hub.challenge']);
    } else {
      res.sendStatus(403);
    }
    return;
  }
  if (req.method !== 'POST' || !firmaValida(req)) {
    res.sendStatus(401);
    return;
  }
  try {
    for (const entrada of req.body.entry ?? []) {
      for (const cambio of entrada.changes ?? []) {
        const v = cambio.value ?? {};
        for (const s of v.statuses ?? []) await actualizarEstado(s);
        if (!v.messages?.length) continue;
        const negocio = await negocioPorNumeroMeta(v.metadata?.phone_number_id);
        if (!negocio) continue;
        for (const m of v.messages) {
          const contacto = v.contacts?.find((c) => c.wa_id === m.from);
          await registrarEntrante(negocio, m.from, contacto?.profile?.name, textoDe(m));
        }
      }
    }
  } catch (e) {
    logger.error('Error en el webhook', e);
  }
  res.sendStatus(200);
});
