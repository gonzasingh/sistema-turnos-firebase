import { rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  isLidUser,
  isPnUser,
  useMultiFileAuthState
} from 'baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { REINTENTOS, proximaEspera, linkReservas, linkTurno } from '../../compartido/mensajes.js';
import { ahoraEn } from '../../compartido/fechas.js';
import { normalizarTelefono } from '../../compartido/telefono.js';
import { crearReservas } from '../../compartido/reservas.js';
import { responder } from './conversacion.js';

const NEGOCIOS = (process.env.NEGOCIOS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const APP_URL = process.env.APP_URL ?? '';
const SESIONES = process.env.CARPETA_SESIONES ?? './sesiones';
const PAUSA_MIN = Number(process.env.PAUSA_ENTRE_MENSAJES_MS ?? 2500);

if (!NEGOCIOS.length) {
  console.error('Falta la variable NEGOCIOS. Mirá el .env.ejemplo');
  process.exit(1);
}

initializeApp();
const db = getFirestore();
const log = pino({ level: process.env.LOG ?? 'info' });
const silencio = pino({ level: 'silent' });
const sesiones = new Map();

// Las mismas reglas que la web, corriendo en esta máquina. Con APP_URL los mensajes llevan el link al turno;
// sin ella le piden al cliente que responda por el chat.
const reservas = crearReservas({
  db,
  FieldValue,
  Timestamp,
  fallar: (codigo, mensaje) => Object.assign(new Error(mensaje), { codigo: codigo.toUpperCase().replaceAll('-', '_') }),
  linksDe: (negocio, turnoId, token, telefono) =>
    APP_URL
      ? { link: linkTurno(APP_URL, negocio.id, turnoId, token), linkReservas: linkReservas(APP_URL, negocio.id, telefono) }
      : { link: null, linkReservas: null }
});

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function estadoRef(negocioId) {
  return db.doc(`negocios/${negocioId}/privado/whatsapp`);
}

async function leerNegocio(negocioId) {
  const snap = await db.doc(`negocios/${negocioId}`).get();
  return { id: snap.id, ...snap.data() };
}

function telefonoDe(clave) {
  const jid = clave.remoteJid ?? '';
  if (isPnUser(jid)) return jid.split('@')[0];
  if (isLidUser(jid) && clave.remoteJidAlt) return clave.remoteJidAlt.split('@')[0];
  return null;
}

function textoDe(m) {
  const c = m.message ?? {};
  return c.conversation ?? c.extendedTextMessage?.text ?? c.buttonsResponseMessage?.selectedDisplayText ?? '[archivo]';
}

async function cargarAgenda(negocioId, desde, hasta) {
  const base = db.doc(`negocios/${negocioId}`);
  const [servicios, equipo, bloqueos, ocupados] = await Promise.all([
    base.collection('servicios').get(),
    base.collection('equipo').get(),
    base.collection('bloqueos').where('hasta', '>=', desde).get(),
    base.collection('ocupados').where('fecha', '>=', desde).where('fecha', '<=', hasta).get()
  ]);
  return {
    servicios: servicios.docs.map((d) => ({ id: d.id, ...d.data() })),
    equipo: equipo.docs.map((d) => ({ id: d.id, ...d.data() })),
    bloqueos: bloqueos.docs.map((d) => d.data()),
    ocupados: new Set(ocupados.docs.map((d) => d.id))
  };
}

async function atender(sesion, jid, telefono, nombre, recibido) {
  const { negocioId } = sesion;
  const negocio = await leerNegocio(negocioId);
  const ref = db.doc(`negocios/${negocioId}/conversaciones/${telefono}`);
  const snap = await ref.get();
  const previo = snap.exists ? snap.data() : {};

  const ahora = ahoraEn(negocio.zonaHoraria);
  const clienteId = normalizarTelefono(telefono, negocio.pais ?? '54') || telefono;
  const turnos = await db.collection(`negocios/${negocioId}/turnos`).where('clienteId', '==', clienteId).where('estado', '==', 'confirmado').get();
  const proximos = turnos.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((t) => t.fecha > ahora.fecha || (t.fecha === ahora.fecha && t.hora > ahora.min))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora - b.hora);

  const r = await responder({
    flujo: previo.flujo,
    texto: recibido,
    negocio,
    telefono: clienteId,
    nombrePerfil: nombre ?? previo.nombre ?? null,
    proximos,
    agenda: (desde, hasta) => cargarAgenda(negocioId, desde, hasta),
    reservar: (datos) => reservas.crearTurno(negocio, datos),
    cancelar: (turnoId) => {
      const turno = proximos.find((t) => t.id === turnoId);
      return reservas.cancelarTurno(negocio, db.doc(`negocios/${negocioId}/turnos/${turnoId}`), turno);
    }
  });

  // El saludo sale como mucho una vez cada 6 h; las respuestas de una reserva en curso, siempre.
  const callar = r.saludo && Date.now() - (previo.ultimaRespuesta?.toMillis() ?? 0) < 6 * 3600000;
  if (r.respuesta && !callar) {
    await sesion.sock.sendPresenceUpdate('composing', jid).catch(() => {});
    await esperar(800 + Math.random() * 700);
    await sesion.sock.sendMessage(jid, { text: r.respuesta });
    await sesion.sock.sendPresenceUpdate('paused', jid).catch(() => {});
  }

  const datos = {
    telefono,
    nombre: nombre ?? previo.nombre ?? null,
    ultimoEntrante: FieldValue.serverTimestamp(),
    ultimoTexto: String(recibido).slice(0, 300),
    flujo: r.flujo
  };
  if (r.saludo && !callar) datos.ultimaRespuesta = FieldValue.serverTimestamp();
  await ref.set(datos, { mergeFields: Object.keys(datos) });
}

// Los mensajes de una misma persona se atienden de a uno y en orden.
const enCurso = new Map();

function enOrden(clave, tarea) {
  const siguiente = (enCurso.get(clave) ?? Promise.resolve()).then(tarea);
  const cola = siguiente.catch(() => {}).finally(() => {
    if (enCurso.get(clave) === cola) enCurso.delete(clave);
  });
  enCurso.set(clave, cola);
  return siguiente;
}

async function tomar(ref) {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().estado !== 'pendiente') return null;
    tx.update(ref, { estado: 'enviando', tomadoEn: FieldValue.serverTimestamp() });
    return snap.data();
  });
}

async function fallo(ref, previos, error, definitivo = false) {
  const intentos = previos + 1;
  if (definitivo || intentos > REINTENTOS) {
    await ref.update({ estado: 'fallido', intentos, error, falloEn: FieldValue.serverTimestamp() });
    return;
  }
  await ref.update({
    estado: 'pendiente',
    intentos,
    error,
    proximoIntento: Timestamp.fromMillis(Date.now() + proximaEspera(intentos) * 60000)
  });
}

async function enviar(sesion, doc) {
  const msj = await tomar(doc.ref);
  if (!msj) return;
  if (msj.tipo !== 'cancelacion' && msj.tipo !== 'respuesta' && msj.vence && msj.vence.toMillis() < Date.now()) {
    await doc.ref.update({ estado: 'vencido' });
    return;
  }
  try {
    const [destino] = await sesion.sock.onWhatsApp(msj.telefono);
    if (!destino?.exists) {
      await fallo(doc.ref, msj.intentos ?? 0, 'Ese número no tiene WhatsApp', true);
      return;
    }
    await sesion.sock.sendPresenceUpdate('composing', destino.jid).catch(() => {});
    await esperar(1200 + Math.random() * 1500);
    const enviado = await sesion.sock.sendMessage(destino.jid, { text: msj.texto });
    await sesion.sock.sendPresenceUpdate('paused', destino.jid).catch(() => {});
    await doc.ref.update({
      estado: 'enviado',
      enviadoEn: FieldValue.serverTimestamp(),
      idExterno: enviado?.key?.id ?? null,
      modo: 'texto',
      error: null
    });
    log.info({ negocio: sesion.negocioId, tipo: msj.tipo }, 'mensaje enviado');
  } catch (e) {
    log.warn({ negocio: sesion.negocioId, error: e.message }, 'no se pudo enviar');
    await fallo(doc.ref, msj.intentos ?? 0, String(e.message ?? e).slice(0, 300));
  }
}

async function procesarCola(sesion) {
  if (sesion.trabajando || !sesion.conectado) return;
  sesion.trabajando = true;
  try {
    const snap = await db
      .collection(`negocios/${sesion.negocioId}/mensajes`)
      .where('via', '==', 'web')
      .where('estado', '==', 'pendiente')
      .get();
    const listos = snap.docs
      .filter((d) => d.data().proximoIntento.toMillis() <= Date.now())
      .sort((a, b) => a.data().proximoIntento.toMillis() - b.data().proximoIntento.toMillis());
    for (const doc of listos) {
      if (!sesion.conectado) break;
      await enviar(sesion, doc);
      await esperar(PAUSA_MIN + Math.random() * PAUSA_MIN);
    }
  } catch (e) {
    log.error({ negocio: sesion.negocioId, error: e.message }, 'error procesando la cola');
  } finally {
    sesion.trabajando = false;
  }
}

async function liberarTrabados(negocioId) {
  const snap = await db.collection(`negocios/${negocioId}/mensajes`).where('via', '==', 'web').where('estado', '==', 'enviando').get();
  await Promise.all(snap.docs.map((d) => d.ref.update({ estado: 'pendiente' })));
}

async function conectar(negocioId) {
  const carpeta = join(SESIONES, negocioId);
  mkdirSync(carpeta, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(carpeta);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
  const sock = makeWASocket({
    version,
    auth: state,
    logger: silencio,
    browser: Browsers.ubuntu('Turnos'),
    markOnlineOnConnect: false,
    syncFullHistory: false
  });

  const sesion = sesiones.get(negocioId) ?? { negocioId, conectado: false, trabajando: false };
  sesion.sock = sock;
  sesiones.set(negocioId, sesion);

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      log.info({ negocio: negocioId }, 'escaneá el QR desde el panel o desde la terminal');
      console.log(await QRCode.toString(qr, { type: 'terminal', small: true }));
      await estadoRef(negocioId).set(
        { estado: 'esperando_qr', qr: await QRCode.toDataURL(qr, { margin: 1, width: 360 }), actualizado: FieldValue.serverTimestamp() },
        { merge: true }
      );
    }
    if (connection === 'open') {
      sesion.conectado = true;
      const numero = sock.user?.id?.split(':')[0]?.split('@')[0] ?? null;
      log.info({ negocio: negocioId, numero }, 'WhatsApp conectado');
      await estadoRef(negocioId).set(
        { estado: 'conectado', qr: null, numero, nombre: sock.user?.name ?? null, conectadoEn: FieldValue.serverTimestamp(), actualizado: FieldValue.serverTimestamp() },
        { merge: true }
      );
      procesarCola(sesion);
    }
    if (connection === 'close') {
      sesion.conectado = false;
      const codigo = lastDisconnect?.error?.output?.statusCode;
      if (codigo === DisconnectReason.loggedOut) {
        log.warn({ negocio: negocioId }, 'se cerró la sesión desde el teléfono');
        rmSync(carpeta, { recursive: true, force: true });
        await estadoRef(negocioId).set({ estado: 'desvinculado', qr: null, actualizado: FieldValue.serverTimestamp() }, { merge: true });
      } else {
        await estadoRef(negocioId).set({ estado: 'reconectando', actualizado: FieldValue.serverTimestamp() }, { merge: true });
      }
      setTimeout(() => conectar(negocioId), codigo === DisconnectReason.loggedOut ? 2000 : 4000);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      if (m.key.fromMe || !m.message) continue;
      const telefono = telefonoDe(m.key);
      if (!telefono) continue;
      try {
        await enOrden(`${negocioId}/${telefono}`, () => atender(sesion, m.key.remoteJid, telefono, m.pushName ?? null, textoDe(m)));
      } catch (e) {
        log.error({ negocio: negocioId, error: e.message }, 'no se pudo atender el mensaje entrante');
      }
    }
  });

  return sesion;
}

for (const negocioId of NEGOCIOS) {
  await liberarTrabados(negocioId);
  const sesion = await conectar(negocioId);
  db.collection(`negocios/${negocioId}/mensajes`)
    .where('via', '==', 'web')
    .where('estado', '==', 'pendiente')
    .onSnapshot(
      () => procesarCola(sesion),
      (e) => log.error({ negocio: negocioId, error: e.message }, 'se cortó la escucha de mensajes')
    );
  setInterval(() => procesarCola(sesion), 20000);
  setInterval(
    () => estadoRef(negocioId).set({ latido: FieldValue.serverTimestamp() }, { merge: true }).catch(() => {}),
    60000
  );
  await estadoRef(negocioId).set({ latido: FieldValue.serverTimestamp() }, { merge: true });
}

log.info(`Atendiendo: ${NEGOCIOS.join(', ')}`);
