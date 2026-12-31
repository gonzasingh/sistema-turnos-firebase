import { rmSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  useMultiFileAuthState
} from 'baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import * as webpush from 'web-push';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { REINTENTOS, enviaAviso, proximaEspera, linkMapa, linkReservas, linkTurno } from '../../compartido/mensajes.js';
import { ahoraEn } from '../../compartido/fechas.js';
import { normalizarTelefono } from '../../compartido/telefono.js';
import { crearPush } from '../../compartido/push.js';
import { crearReservas } from '../../compartido/reservas.js';
import { crearAgente } from '../../compartido/agente.js';
import { crearCofre, crearClaveDe } from '../../compartido/cofre.js';
import { crearGemini } from '../../compartido/gemini.js';
import { crearMercadoPago } from '../../compartido/mercadopago.js';
import { responder } from './conversacion.js';
import { adjuntoDe, crearAgrupador, crearTurnos, crearVistasPrevias, numeroDe, resumenDe, telefonoDe, textoDe } from './mensajes.js';

const NEGOCIOS = (process.env.NEGOCIOS ?? '*').split(',').map((s) => s.trim()).filter(Boolean);
// Con "*" atiende a todos los negocios que usan WhatsApp Web, incluidos los que se den de alta después.
const TODOS = !NEGOCIOS.length || NEGOCIOS.includes('*');
const APP_URL = process.env.APP_URL ?? '';
const SESIONES = process.env.CARPETA_SESIONES ?? './sesiones';
const PAUSA_MIN = Number(process.env.PAUSA_ENTRE_MENSAJES_MS ?? 2500);
// Cuánto se espera a que la persona termine de escribir antes de que conteste el asistente.
const ESPERA = Number(process.env.ESPERA_ANTES_DE_RESPONDER_MS ?? 5000);
const MAX_ADJUNTO = 15 * 1024 * 1024;

initializeApp();
const db = getFirestore();
const log = pino({ level: process.env.LOG ?? 'info' });
const silencio = pino({ level: 'silent' });
const sesiones = new Map();

const fallar = (codigo, mensaje) => Object.assign(new Error(mensaje), { codigo: codigo.toUpperCase().replaceAll('-', '_') });
// El asistente con Gemini y la seña con Mercado Pago. Sin CLAVE_CIFRADO (la misma que en Vercel) no se pueden leer las claves
// de cada negocio y contesta la reserva por pasos de siempre.
const cofre = process.env.CLAVE_CIFRADO ? crearCofre(process.env.CLAVE_CIFRADO) : null;

// La seña necesita APP_URL: Mercado Pago avisa el pago a la API de Vercel, que confirma el turno.
let mercadoPago = null;
const cobros = cofre && APP_URL ? { cobrar: (...a) => mercadoPago.cobrar(...a), devolver: (...a) => mercadoPago.devolver(...a) } : null;

// Las mismas reglas que la web, corriendo en esta máquina. Con APP_URL los mensajes llevan el link al turno;
// sin ella le piden al cliente que responda por el chat.
const reservas = crearReservas({
  db,
  FieldValue,
  Timestamp,
  fallar,
  cobros,
  notificar: crearPush({ db, FieldValue, fallar, webpush, contacto: APP_URL.startsWith('https:') ? APP_URL : 'https://sa-turno.vercel.app' }).notificar,
  linksDe: (negocio, turnoId, token, telefono) =>
    APP_URL
      ? { link: linkTurno(APP_URL, negocio.id, turnoId, token), linkReservas: linkReservas(APP_URL, negocio.id, telefono), linkMapa: linkMapa(APP_URL, negocio.id) }
      : { link: null, linkReservas: null, linkMapa: null }
});
if (cobros) {
  mercadoPago = crearMercadoPago({
    db,
    FieldValue,
    fallar,
    cofre,
    reservas,
    direccion: () => APP_URL,
    clientId: process.env.MP_CLIENT_ID ?? '',
    clientSecret: process.env.MP_CLIENT_SECRET ?? ''
  });
}
const agente = cofre
  ? crearAgente({
      db,
      FieldValue,
      Timestamp,
      reservas,
      modelo: crearGemini(),
      claveDe: crearClaveDe({ db, cofre }),
      linkReservas: (negocio, telefono) => (APP_URL ? linkReservas(APP_URL, negocio.id, telefono) : '')
    })
  : null;
if (!agente) log.warn('Sin CLAVE_CIFRADO: el asistente con Gemini queda apagado y contesta la reserva por pasos');

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const enTurno = crearTurnos();
const vistaPrevia = crearVistasPrevias({ base: APP_URL });

function estadoRef(negocioId) {
  return db.doc(`negocios/${negocioId}/privado/whatsapp`);
}

// En la ficha, para que la web no prometa mensajes que no van a salir.
async function marcarVinculo(negocioId, conectado) {
  await db.doc(`negocios/${negocioId}`).update({ 'whatsapp.conectado': conectado });
}

async function leerNegocio(negocioId) {
  const snap = await db.doc(`negocios/${negocioId}`).get();
  return { id: snap.id, ...snap.data() };
}

const numeroPropio = (sesion) => numeroDe(sesion.sock.user?.id);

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

// La reserva por pasos de siempre, para cuando el asistente está apagado o no está en el plan.
// Devuelve lo que contestó, si contestó algo.
async function reglaDeSiempre(sesion, negocio, jid, clienteId, nombre, recibido) {
  const negocioId = negocio.id;
  if (!enviaAviso(negocio, 'respuesta')) return null;
  const ref = db.doc(`negocios/${negocioId}/conversaciones/${clienteId}`);
  const snap = await ref.get();
  const previo = snap.exists ? snap.data() : {};

  const ahora = ahoraEn(negocio.zonaHoraria);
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
  const contesta = Boolean(r.respuesta && !callar);
  if (contesta) await mandar(sesion, jid, [r.respuesta]);

  const datos = {
    telefono: clienteId,
    nombre: nombre ?? previo.nombre ?? null,
    ultimoEntrante: FieldValue.serverTimestamp(),
    ultimoTexto: String(recibido).slice(0, 300),
    flujo: r.flujo
  };
  if (r.saludo && !callar) datos.ultimaRespuesta = FieldValue.serverTimestamp();
  await ref.set(datos, { mergeFields: Object.keys(datos) });
  return contesta ? r.respuesta : null;
}

async function mandar(sesion, jid, textos) {
  for (const texto of textos) {
    await sesion.sock.sendPresenceUpdate('composing', jid).catch(() => {});
    await esperar(800 + Math.min(2600, texto.length * 15) + Math.random() * 600);
    await sesion.sock.sendMessage(jid, { text: texto });
  }
  await sesion.sock.sendPresenceUpdate('paused', jid).catch(() => {});
}

async function atender(sesion, { jid, telefono, nombre, texto, textos = [], adjunto }) {
  const negocio = await leerNegocio(sesion.negocioId);
  if (negocio.activo === false) return;
  const clienteId = normalizarTelefono(telefono, negocio.pais ?? '54') || telefono;
  // Mientras se le contesta, la confirmación de un turno recién reservado espera: así llega después de la respuesta.
  sesion.atendiendo.add(clienteId);
  try {
    let r = { apagado: true };
    if (agente) {
      r = await agente.atender({ negocioId: negocio.id, telefono: clienteId, nombre: nombre ?? '', texto, adjunto, miniatura: adjunto?.miniatura ?? '' });
      if (r.error) log.warn({ negocio: negocio.id, error: r.error }, 'el asistente no respondió; contesta la reserva por pasos');
      if (r.mensajes.length) await mandar(sesion, jid, r.mensajes.map((m) => m.texto));
    }
    // Lo atiende una persona del negocio: no se contesta nada.
    if (!r.apagado) return;
    for (const recibido of textos.length ? textos : ['[archivo]']) {
      const respuesta = await reglaDeSiempre(sesion, negocio, jid, clienteId, nombre, recibido);
      if (respuesta && r.registrar) await agente.anotarRespuesta(negocio.id, clienteId, respuesta);
    }
  } finally {
    sesion.atendiendo.delete(clienteId);
    procesarCola(sesion);
  }
}

const horaDe = (m) => Number(m.messageTimestamp) * 1000 || Date.now();

// Lo que el dueño manda desde el celular o desde otro dispositivo. Lo que manda este servicio llega como 'append' y no pasa por acá.
async function escribioElDueno(sesion, telefono, m) {
  const texto = resumenDe(m.message);
  if (!texto || !agente || telefono === numeroPropio(sesion)) return;
  const negocio = await leerNegocio(sesion.negocioId);
  await agente.escribioElNegocio(negocio, {
    telefono: normalizarTelefono(telefono, negocio.pais ?? '54') || telefono,
    texto,
    enviado: horaDe(m),
    entro: sesion.entraron.get(telefono) ?? 0
  });
}

async function recibir(sesion, m) {
  if (!m.message) return;
  const telefono = await telefonoDe(m.key, numeroPropio(sesion), (lid) => sesion.sock.signalRepository?.lidMapping?.getPNForLID(lid));
  if (!telefono) return;
  if (m.key.fromMe) return escribioElDueno(sesion, telefono, m);
  const texto = textoDe(m.message);
  const archivo = adjuntoDe(m.message);
  if (!texto && !archivo) return;
  sesion.entraron.set(telefono, horaDe(m));
  let adjunto = null;
  // Las fotos y los audios solo le sirven al asistente: los escucha o los mira y contesta por escrito.
  if (archivo && agente) {
    const datos = await downloadMediaMessage(m, 'buffer', {}, { logger: silencio, reuploadRequest: sesion.sock.updateMediaMessage }).catch(() => null);
    if (datos && datos.length <= MAX_ADJUNTO) {
      const miniatura = archivo.miniatura ? `data:image/jpeg;base64,${Buffer.from(archivo.miniatura).toString('base64')}` : '';
      adjunto = { mime: archivo.mime, datos: datos.toString('base64'), miniatura };
    }
  }
  sesion.agrupador.sumar(telefono, { jid: m.key.remoteJid, telefono, nombre: m.pushName ?? null, texto, adjunto });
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
  const viejo = msj.tipo === 'cancelacion' && msj.creado && Date.now() - msj.creado.toMillis() > 24 * 3600000;
  if (viejo || (msj.tipo !== 'cancelacion' && msj.tipo !== 'respuesta' && msj.vence && msj.vence.toMillis() < Date.now())) {
    await doc.ref.update({ estado: 'vencido' });
    return;
  }
  try {
    // Se mira al momento de enviar: si lo apagaron después de programarlo, no sale.
    const negocio = await leerNegocio(sesion.negocioId);
    if (!enviaAviso(negocio, msj.tipo)) {
      await doc.ref.update({ estado: 'cancelado', error: 'Aviso apagado' });
      return;
    }
    const [destino] = await sesion.sock.onWhatsApp(msj.telefono);
    if (!destino?.exists) {
      await fallo(doc.ref, msj.intentos ?? 0, 'Ese número no tiene WhatsApp', true);
      return;
    }
    await sesion.sock.sendPresenceUpdate('composing', destino.jid).catch(() => {});
    await esperar(1200 + Math.random() * 1500);
    const enviado = await sesion.sock.sendMessage(destino.jid, { text: msj.texto, linkPreview: negocio ? await vistaPrevia(negocio, msj) : undefined });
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
  if (!sesion.conectado) return;
  if (sesion.trabajando) {
    sesion.otraVez = true;
    return;
  }
  sesion.trabajando = true;
  sesion.otraVez = false;
  try {
    // Los pendientes los mantiene al día la escucha: así no se consulta la base cada 20 segundos.
    const listos = sesion.pendientes
      .filter((d) => d.data().proximoIntento.toMillis() <= Date.now() && !sesion.atendiendo.has(d.data().telefono))
      .sort((a, b) => a.data().proximoIntento.toMillis() - b.data().proximoIntento.toMillis());
    for (const doc of listos) {
      if (!sesion.conectado || sesion.cerrada) break;
      await enviar(sesion, doc);
      await esperar(PAUSA_MIN + Math.random() * PAUSA_MIN);
    }
  } catch (e) {
    log.error({ negocio: sesion.negocioId, error: e.message }, 'error procesando la cola');
  } finally {
    sesion.trabajando = false;
    if (sesion.otraVez) procesarCola(sesion);
  }
}

async function liberarTrabados(negocioId) {
  const snap = await db.collection(`negocios/${negocioId}/mensajes`).where('via', '==', 'web').where('estado', '==', 'enviando').get();
  await Promise.all(snap.docs.map((d) => d.ref.update({ estado: 'pendiente' })));
}

async function conectar(sesion) {
  const { negocioId } = sesion;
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

  if (sesion.cerrada) return sock.end();
  sesion.sock = sock;

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (sesion.cerrada) return;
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
      const numero = numeroDe(sock.user?.id) || null;
      log.info({ negocio: negocioId, numero }, 'WhatsApp conectado');
      await estadoRef(negocioId).set(
        { estado: 'conectado', qr: null, numero, nombre: sock.user?.name ?? null, conectadoEn: FieldValue.serverTimestamp(), actualizado: FieldValue.serverTimestamp() },
        { merge: true }
      );
      await marcarVinculo(negocioId, true);
      procesarCola(sesion);
    }
    if (connection === 'close') {
      sesion.conectado = false;
      const codigo = lastDisconnect?.error?.output?.statusCode;
      // Nadie escaneó el código a tiempo: con "*" se deja de intentar hasta que lo pidan de nuevo.
      if (TODOS && !state.creds.me && codigo === DisconnectReason.timedOut) {
        await estadoRef(negocioId).set({ estado: 'sin_vincular', qr: null, actualizado: FieldValue.serverTimestamp() }, { merge: true });
        soltar(negocioId);
        return;
      }
      if (codigo === DisconnectReason.loggedOut) {
        log.warn({ negocio: negocioId }, 'se cerró la sesión desde el teléfono');
        rmSync(carpeta, { recursive: true, force: true });
        await estadoRef(negocioId).set({ estado: 'desvinculado', qr: null, actualizado: FieldValue.serverTimestamp() }, { merge: true });
        await marcarVinculo(negocioId, false);
      } else {
        await estadoRef(negocioId).set({ estado: 'reconectando', actualizado: FieldValue.serverTimestamp() }, { merge: true });
      }
      if (TODOS && codigo === DisconnectReason.loggedOut) {
        soltar(negocioId);
        return;
      }
      const reconectar = () => !sesion.cerrada && conectar(sesion).catch((e) => {
        log.error({ negocio: negocioId, error: e.message }, 'no se pudo reconectar');
        setTimeout(reconectar, 30000);
      });
      setTimeout(reconectar, codigo === DisconnectReason.loggedOut ? 2000 : 4000);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      await recibir(sesion, m).catch((e) => log.error({ negocio: negocioId, error: e.message }, 'no se pudo leer un mensaje entrante'));
    }
  });
}

async function atenderNegocio(negocioId) {
  if (sesiones.has(negocioId)) return;
  const sesion = { negocioId, conectado: false, trabajando: false, cerrada: false, pendientes: [], parar: [], atendiendo: new Set(), entraron: new Map() };
  // Con el asistente se espera un momento por si la persona sigue escribiendo; sin él se contesta enseguida.
  sesion.agrupador = crearAgrupador(agente ? ESPERA : 0, (mensaje) =>
    enTurno(`${negocioId}/${mensaje.telefono}`, () => !sesion.cerrada && atender(sesion, mensaje)).catch((e) =>
      log.error({ negocio: negocioId, error: e.message }, 'no se pudo atender el mensaje entrante')
    )
  );
  sesiones.set(negocioId, sesion);
  await liberarTrabados(negocioId);
  await conectar(sesion);
  if (sesion.cerrada) return;
  const dejarDeEscuchar = db
    .collection(`negocios/${negocioId}/mensajes`)
    .where('via', '==', 'web')
    .where('estado', '==', 'pendiente')
    .onSnapshot(
      (snap) => {
        sesion.pendientes = snap.docs;
        procesarCola(sesion);
      },
      (e) => log.error({ negocio: negocioId, error: e.message }, 'se cortó la escucha de mensajes')
    );
  const cola = setInterval(() => procesarCola(sesion), 20000);
  const latir = () => estadoRef(negocioId).set({ latido: FieldValue.serverTimestamp() }, { merge: true }).catch(() => {});
  const latido = setInterval(latir, 5 * 60000);
  sesion.parar.push(dejarDeEscuchar, () => clearInterval(cola), () => clearInterval(latido));
  await latir();
  log.info({ negocio: negocioId }, 'atendiendo');
}

function soltar(negocioId) {
  const sesion = sesiones.get(negocioId);
  if (!sesion) return;
  sesion.cerrada = true;
  sesiones.delete(negocioId);
  sesion.parar.forEach((parar) => parar());
  sesion.sock?.end();
}

// El negocio se eliminó o dejó de usar WhatsApp Web: se desvincula del teléfono y se borra su sesión.
async function dejarNegocio(negocioId) {
  const sesion = sesiones.get(negocioId);
  if (sesion) {
    sesion.cerrada = true;
    if (sesion.conectado) await sesion.sock.logout().catch(() => {});
    soltar(negocioId);
  }
  rmSync(join(SESIONES, negocioId), { recursive: true, force: true });
  log.info({ negocio: negocioId }, 'ya no se atiende');
}

const conocidos = new Set(TODOS ? [] : NEGOCIOS);

function atenderConReintento(negocioId) {
  atenderNegocio(negocioId).catch((e) => {
    log.error({ negocio: negocioId, error: e.message }, 'no se pudo atender el negocio; se reintenta');
    soltar(negocioId);
    setTimeout(() => conocidos.has(negocioId) && atenderConReintento(negocioId), 30000);
  });
}

function vinculado(negocioId) {
  try {
    return Boolean(JSON.parse(readFileSync(join(SESIONES, negocioId, 'creds.json'), 'utf8')).me);
  } catch {
    return false;
  }
}

// Con "*" solo se conectan los ya vinculados. Los demás esperan a que alguien pida el código desde su panel,
// así no se gastan escrituras generando códigos que nadie va a escanear.
if (TODOS) {
  const pedidos = new Map();
  db.collection('negocios')
    .where('whatsapp.via', '==', 'web')
    .onSnapshot(
      (snap) => {
        for (const cambio of snap.docChanges()) {
          const { id } = cambio.doc;
          if (cambio.type === 'removed') {
            conocidos.delete(id);
            pedidos.delete(id);
            dejarNegocio(id).catch((e) => log.error({ negocio: id, error: e.message }, 'no se pudo desvincular'));
            continue;
          }
          const { pedidoQr: pedido = null, conectado } = cambio.doc.data().whatsapp;
          if (cambio.type === 'added' && conectado !== false && !vinculado(id)) {
            marcarVinculo(id, false).catch((e) => log.warn({ negocio: id, error: e.message }, 'no se pudo anotar que falta vincular'));
          }
          const pidieron = cambio.type === 'modified' && pedido !== pedidos.get(id);
          conocidos.add(id);
          pedidos.set(id, pedido);
          if (pidieron || (cambio.type === 'added' && vinculado(id))) atenderConReintento(id);
        }
      },
      (e) => {
        log.error({ error: e.message }, 'se cortó la escucha de negocios');
        process.exit(1);
      }
    );
  log.info('Atendiendo a todos los negocios con WhatsApp Web');
} else {
  NEGOCIOS.forEach(atenderConReintento);
}
