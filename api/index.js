import express from 'express';
import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { crearAgente } from '../compartido/agente.js';
import { cofreDesde, crearClaveDe } from '../compartido/cofre.js';
import { crearGemini } from '../compartido/gemini.js';
import { linkReservas, linkTurno } from '../compartido/mensajes.js';
import { crearOperaciones } from '../compartido/operaciones.js';
import { crearReservas } from '../compartido/reservas.js';
import { crearAdministracion } from './admin.js';
import { crearAsistente } from './asistente.js';
import { crearCalendario } from './calendario.js';
import { crearMeta, firmaValida } from './meta.js';
import { crearPedidos } from './pedidos.js';
import { atender, fallar } from './protocolo.js';
import { crearEntrantes } from './whatsapp.js';

// En Vercel la clave llega en una variable; en tu compu, con GOOGLE_APPLICATION_CREDENTIALS.
const cuenta = process.env.FIREBASE_SERVICE_ACCOUNT;
initializeApp(cuenta ? { credential: cert(JSON.parse(cuenta)) } : undefined);

const db = getFirestore();
const direccion = () => process.env.APP_URL || `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
const linksDe = (negocio, turnoId, token, telefono) => ({
  link: linkTurno(direccion(), negocio.id, turnoId, token),
  linkReservas: linkReservas(direccion(), negocio.id, telefono)
});

// CLAVE_CIFRADO cifra las claves de Gemini y los tokens de Meta. Sin ella, todo lo demás anda igual.
const cofre = cofreDesde(process.env.CLAVE_CIFRADO, fallar);
const meta = crearMeta({
  db,
  FieldValue,
  Timestamp,
  cofre,
  appSecret: process.env.META_APP_SECRET ?? '',
  tokenGlobal: process.env.META_TOKEN ?? '',
  version: process.env.META_GRAPH_VERSION || 'v24.0'
});
const conMeta = Boolean(process.env.META_APP_SECRET && process.env.META_VERIFY_TOKEN);
const reservas = crearReservas({ db, FieldValue, Timestamp, fallar, linksDe });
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

const operaciones = crearOperaciones({ db, FieldValue, Timestamp, fallar, linksDe, enviarAhora: (ref, negocio) => meta.procesarMensaje(ref, negocio) });
const administracion = crearAdministracion({ db, auth: getAuth(), FieldValue, fallar });
const pedidos = crearPedidos({ db, FieldValue, fallar });
const calendario = crearCalendario({ db, FieldValue, fallar, direccion });
const asistente = crearAsistente({ db, FieldValue, Timestamp, fallar, cofre, agente, meta: conMeta ? meta : null });
const todas = { ...operaciones, ...administracion, ...pedidos, ...calendario.operaciones, ...asistente };

// Con la API de Meta no hay quien mire la cola: la confirmación, el cambio o la cancelación salen acá mismo.
const DESPACHAN = new Set(['reservar', 'cambiarTurno', 'cancelarTurno']);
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
    const resultado = await meta.recibir(JSON.parse(req.body.toString('utf8')), atenderEntrante);
    if (resultado) Object.assign(anotacion, { ultimoMensaje: FieldValue.serverTimestamp(), resultado, error: null });
  } catch (e) {
    console.error('whatsapp', e);
    Object.assign(anotacion, { ultimoMensaje: FieldValue.serverTimestamp(), resultado: 'Falló', error: String(e.message).slice(0, 300) });
  }
  await anotarMeta(anotacion);
  res.sendStatus(200);
});

// vercel.json lo llama cada 15 minutos: recordatorios y reintentos de los negocios con la API de Meta.
app.get('/api/avisos', async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.sendStatus(401);
  try {
    res.set('Cache-Control', 'no-store').json({ enviados: await meta.despacharVencidos() });
  } catch (e) {
    console.error('avisos', e);
    res.status(500).json({ error: 'No se pudieron mandar los avisos' });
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
