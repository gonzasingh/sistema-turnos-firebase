import express from 'express';
import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import * as webpush from 'web-push';
import { crearAgente } from '../compartido/agente.js';
import { cofreDesde, crearClaveDe } from '../compartido/cofre.js';
import { crearGemini } from '../compartido/gemini.js';
import { linkMapa, linkReservas, linkTurno } from '../compartido/mensajes.js';
import { direccionDeLogo } from '../compartido/logo.js';
import { crearOperaciones } from '../compartido/operaciones.js';
import { crearPush } from '../compartido/push.js';
import { crearReservas } from '../compartido/reservas.js';
import { crearAdministracion } from './admin.js';
import { crearAsistente } from './asistente.js';
import { crearCalendario } from './calendario.js';
import { crearInstalable } from './instalable.js';
import { crearMercadoPago } from '../compartido/mercadopago.js';
import { crearMeta, firmaValida } from './meta.js';
import { crearPedidos } from './pedidos.js';
import { atender, fallar } from './protocolo.js';
import { crearVistas, ROBOTS } from './vistas.js';
import { crearEntrantes } from './whatsapp.js';

// En Vercel la clave llega en una variable; en tu compu, con GOOGLE_APPLICATION_CREDENTIALS.
const cuenta = process.env.FIREBASE_SERVICE_ACCOUNT;
initializeApp(cuenta ? { credential: cert(JSON.parse(cuenta)) } : undefined);

const db = getFirestore();
const direccion = () => process.env.APP_URL || `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
const linksDe = (negocio, turnoId, token, telefono) => ({
  link: linkTurno(direccion(), negocio.id, turnoId, token),
  linkReservas: linkReservas(direccion(), negocio.id, telefono),
  linkMapa: linkMapa(direccion(), negocio.id)
});

// CLAVE_CIFRADO cifra las claves de Gemini y los tokens de Meta. Sin ella, todo lo demás anda igual.
const cofre = cofreDesde(process.env.CLAVE_CIFRADO, fallar);
const meta = crearMeta({
  db,
  FieldValue,
  Timestamp,
  cofre,
  appId: process.env.META_APP_ID ?? '',
  configId: process.env.META_CONFIG_ID ?? '',
  appSecret: process.env.META_APP_SECRET ?? '',
  tokenGlobal: process.env.META_TOKEN ?? '',
  version: process.env.META_GRAPH_VERSION || 'v24.0',
  encabezado: (negocio) => direccionDeLogo(direccion(), negocio, 'banner')
});
const conMeta = Boolean(process.env.META_APP_SECRET && process.env.META_VERIFY_TOKEN);
// La seña con Mercado Pago. mercadoPago se arma más abajo porque usa estas mismas reservas.
let mercadoPago;
const cobros = {
  cobrar: (...a) => mercadoPago.cobrar(...a),
  devolver: (...a) => mercadoPago.devolver(...a),
  acreditar: (...a) => mercadoPago.acreditar(...a)
};
const push = crearPush({ db, FieldValue, fallar, webpush, contacto: 'https://sa-turno.vercel.app' });
const reservas = crearReservas({ db, FieldValue, Timestamp, fallar, linksDe, notificar: push.notificar, cobros });
mercadoPago = crearMercadoPago({
  db,
  FieldValue,
  fallar,
  cofre,
  reservas,
  direccion,
  clientId: process.env.MP_CLIENT_ID ?? '',
  clientSecret: process.env.MP_CLIENT_SECRET ?? '',
  alConfirmar: async (negocio, turnoId) => {
    if (negocio.whatsapp?.via === 'meta') await meta.despachar(negocio, { turnoId });
  }
});
const agente = crearAgente({
  db,
  FieldValue,
  Timestamp,
  reservas,
  modelo: crearGemini(),
  claveDe: crearClaveDe({ db, cofre }),
  linkReservas: (negocio, telefono) => linksDe(negocio, '', '', telefono).linkReservas
});
const atenderEntrante = crearEntrantes({ db, FieldValue, meta, agente, linksDe });

const operaciones = crearOperaciones({ db, FieldValue, Timestamp, fallar, linksDe, notificar: push.notificar, cobros, enviarAhora: (ref, negocio) => meta.procesarMensaje(ref, negocio) });
const administracion = crearAdministracion({ db, auth: getAuth(), FieldValue, fallar });
const pedidos = crearPedidos({ db, FieldValue, fallar });
const calendario = crearCalendario({ db, FieldValue, fallar, direccion });
const asistente = crearAsistente({ db, FieldValue, Timestamp, fallar, cofre, agente, meta: conMeta ? meta : null });
const todas = { ...operaciones, ...administracion, ...pedidos, ...calendario.operaciones, ...push.operaciones, ...asistente, ...mercadoPago.operaciones };
const vistas = crearVistas({ db, direccion });
const instalable = crearInstalable({ db });

// Con la API de Meta no hay quien mire la cola: la confirmación, el cambio o la cancelación salen acá mismo.
const DESPACHAN = new Set(['reservar', 'cambiarTurno', 'cancelarTurno', 'confirmarTransferencia']);
async function despacharTurno(nombre, d, resultado) {
  const turnoId = d.turnoId ?? resultado?.id;
  if (!DESPACHAN.has(nombre) || !turnoId || typeof d.negocioId !== 'string' || d.negocioId.includes('/')) return;
  const snap = await db.collection('negocios').doc(d.negocioId).get();
  if (snap.exists && snap.data().whatsapp?.via === 'meta') await meta.despachar({ id: snap.id, ...snap.data() }, { turnoId });
}

const app = express();
app.disable('x-powered-by');

app.get('/api/calendario/:archivo', async (req, res) => {
  try {
    const ics = await calendario.armarCalendario(req.params.archivo);
    if (!ics) return res.status(404).set('Cache-Control', 'no-store').type('text/plain').send('Este link de calendario no existe o se cambió.');
    res.status(200).set('Cache-Control', 'private, max-age=300').type('text/calendar; charset=utf-8').send(ics);
  } catch (e) {
    console.error(e);
    res.status(500).set('Cache-Control', 'no-store').type('text/plain').send('No pudimos armar el calendario. Probá en un rato.');
  }
});

const anotarMeta = (datos) =>
  db
    .doc('sistema/whatsapp')
    .set(datos, { merge: true })
    .catch((e) => console.error('anotar', e));

// Meta comprueba el webhook con un GET y después manda los mensajes por POST, firmados con la clave de la app.
app.get('/api/whatsapp', async (req, res) => {
  const valido = Boolean(process.env.META_VERIFY_TOKEN) && req.query['hub.verify_token'] === process.env.META_VERIFY_TOKEN;
  if (req.query['hub.mode'] === 'subscribe' && conMeta) {
    await anotarMeta({ ultimaVerificacion: FieldValue.serverTimestamp(), verificacion: valido ? 'ok' : 'El token de verificación no coincide con META_VERIFY_TOKEN' });
  }
  if (req.query['hub.mode'] !== 'subscribe' || !valido) return res.sendStatus(403);
  res.type('text/plain').send(String(req.query['hub.challenge'] ?? ''));
});

app.post('/api/whatsapp', express.raw({ type: '*/*', limit: '2mb' }), async (req, res) => {
  if (!conMeta || !firmaValida(req.body, req.headers['x-hub-signature-256'], process.env.META_APP_SECRET)) {
    if (conMeta && req.headers['x-hub-signature-256']) await anotarMeta({ firmaInvalida: FieldValue.serverTimestamp() });
    return res.sendStatus(401);
  }
  const anotacion = { ultimoAviso: FieldValue.serverTimestamp() };
  try {
    const resultado = await meta.recibir(JSON.parse(req.body.toString('utf8')), atenderEntrante, agente.escribioElNegocio);
    if (resultado) Object.assign(anotacion, { ultimoMensaje: FieldValue.serverTimestamp(), resultado, error: null });
  } catch (e) {
    console.error('whatsapp', e);
    Object.assign(anotacion, { ultimoMensaje: FieldValue.serverTimestamp(), resultado: 'Falló', error: String(e.message).slice(0, 300) });
  }
  await anotarMeta(anotacion);
  res.sendStatus(200);
});

// Mercado Pago avisa cada pago a la dirección que va en el pago, con el negocio. El pago se vuelve a leer en Mercado Pago.
app.post('/api/mercadopago/aviso', express.json({ limit: '20kb' }), async (req, res) => {
  try {
    const resultado = await mercadoPago.recibirAviso({ query: req.query, cuerpo: req.body ?? {} });
    res.status(200).json({ resultado });
  } catch (e) {
    console.error('aviso mercadopago', e);
    res.sendStatus(500);
  }
});

app.get('/api/mercadopago/vuelta', async (req, res) => {
  res.set('Cache-Control', 'no-store').redirect(302, await mercadoPago.alVolver(req.query));
});

// vercel.json lo llama cada 15 minutos: recordatorios y reintentos de los negocios con la API de Meta, y los horarios apartados sin pagar.
app.get('/api/avisos', async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.sendStatus(401);
  try {
    const soltados = await reservas.vencerApartados().catch((e) => (console.error('apartados', e), 0));
    res.set('Cache-Control', 'no-store').json({ enviados: await meta.despacharVencidos(), soltados });
  } catch (e) {
    console.error('avisos', e);
    res.status(500).json({ error: 'No se pudieron mandar los avisos' });
  }
});

app.get('/api/logo/:negocioId/:archivo', async (req, res) => {
  try {
    const r = await vistas.logo(req.params.negocioId, req.params.archivo, req.query.v);
    if (r.estado !== 200) return res.status(r.estado).set('Cache-Control', 'public, max-age=300').end();
    res.status(200).set('Cache-Control', r.cache).type('image/jpeg').send(r.imagen);
  } catch (e) {
    console.error('logo', e);
    res.status(500).set('Cache-Control', 'no-store').end();
  }
});

app.get('/api/app/:negocioId/:archivo', async (req, res) => {
  try {
    const r = await instalable(req.params.negocioId, req.params.archivo, req.query.v);
    if (!r) return res.status(404).set('Cache-Control', 'public, max-age=300').end();
    res.status(200).set('Cache-Control', r.cache).type(r.tipo).send(r.cuerpo);
  } catch (e) {
    console.error('app', e);
    res.status(500).set('Cache-Control', 'no-store').end();
  }
});

// La dirección que se muestra en la vista previa, sin lo que pueda agregar el ruteo de Vercel.
const rutaDe = (req) => {
  const { negocioId, turnoId } = req.params;
  if (req.path.endsWith('/mapa')) return `/${negocioId}/mapa`;
  if (!turnoId) return `/${negocioId}`;
  return `/${negocioId}/turno/${turnoId}${typeof req.query.t === 'string' ? `?t=${encodeURIComponent(req.query.t)}` : ''}`;
};
const SIN_GUARDAR = { 'Cache-Control': 'private, max-age=300', Vary: 'User-Agent' };

// El link corto a Google Maps de los mensajes. Los robots de vista previa reciben el nombre y el logo del negocio.
app.get('/:negocioId/mapa', async (req, res) => {
  try {
    const agente = req.headers['user-agent'] ?? '';
    if (ROBOTS.test(agente)) return res.status(200).set(SIN_GUARDAR).type('html').send(await vistas.vista(req.params.negocioId, 'mapa', rutaDe(req)));
    const destino = await vistas.mapa(req.params.negocioId, agente);
    if (destino?.html) return res.status(200).set(SIN_GUARDAR).type('html').send(destino.html);
    res.set(SIN_GUARDAR).redirect(302, destino?.ir ?? `/${encodeURIComponent(req.params.negocioId)}`);
  } catch (e) {
    console.error('mapa', e);
    res.redirect(302, `/${encodeURIComponent(req.params.negocioId)}`);
  }
});

// Solo llegan los robots de vista previa (vercel.json): las personas ven la web de siempre.
app.get(['/:negocioId', '/:negocioId/turno/:turnoId'], async (req, res) => {
  try {
    const html = await vistas.vista(req.params.negocioId, req.params.turnoId ? 'turno' : 'negocio', rutaDe(req));
    res.status(200).set(SIN_GUARDAR).type('html').send(html);
  } catch (e) {
    console.error('vista', e);
    res.status(500).set('Cache-Control', 'no-store').type('text/plain').send('No pudimos armar la vista previa.');
  }
});

// La charla de prueba puede llevar una foto.
const cuerpoDe = (req, res, next) => express.json({ limit: req.params.nombre === 'probarAgente' ? '1mb' : '20kb' })(req, res, next);

app.post('/api/:nombre', cuerpoDe, async (req, res) => {
  const r = await atender({
    operaciones: todas,
    verificarToken: (token) => getAuth().verifyIdToken(token),
    nombre: req.params.nombre,
    autorizacion: req.headers.authorization,
    cuerpo: req.body
  });
  if (r.estado === 200) await despacharTurno(req.params.nombre, req.body?.data ?? {}, r.cuerpo.result).catch((e) => console.error('despachar', e));
  res.status(r.estado).set('Cache-Control', 'no-store').json(r.cuerpo);
});

if (!process.env.VERCEL) {
  const puerto = Number(process.env.PORT) || 3001;
  app.listen(puerto, '127.0.0.1', () => console.log(`API en http://localhost:${puerto}`));
}

export default app;
