import express from 'express';
import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { linkReservas, linkTurno } from '../compartido/mensajes.js';
import { crearOperaciones } from '../compartido/operaciones.js';
import { crearAdministracion } from './admin.js';
import { crearCalendario } from './calendario.js';
import { crearPedidos } from './pedidos.js';
import { atender, fallar } from './protocolo.js';

// En Vercel la clave llega en una variable; en tu compu, con GOOGLE_APPLICATION_CREDENTIALS.
const cuenta = process.env.FIREBASE_SERVICE_ACCOUNT;
initializeApp(cuenta ? { credential: cert(JSON.parse(cuenta)) } : undefined);

const direccion = () => process.env.APP_URL || `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;

const operaciones = crearOperaciones({
  db: getFirestore(),
  FieldValue,
  Timestamp,
  fallar,
  linksDe: (negocio, turnoId, token, telefono) => ({
    link: linkTurno(direccion(), negocio.id, turnoId, token),
    linkReservas: linkReservas(direccion(), negocio.id, telefono)
  })
});

const administracion = crearAdministracion({ db: getFirestore(), auth: getAuth(), FieldValue, fallar });
const pedidos = crearPedidos({ db: getFirestore(), FieldValue, fallar });
const calendario = crearCalendario({ db: getFirestore(), FieldValue, fallar, direccion });
const todas = { ...operaciones, ...administracion, ...pedidos, ...calendario.operaciones };

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '20kb' }));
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

app.post('/api/:nombre', async (req, res) => {
  const r = await atender({
    operaciones: todas,
    verificarToken: (token) => getAuth().verifyIdToken(token),
    nombre: req.params.nombre,
    autorizacion: req.headers.authorization,
    cuerpo: req.body
  });
  res.status(r.estado).set('Cache-Control', 'no-store').json(r.cuerpo);
});

if (!process.env.VERCEL) {
  const puerto = Number(process.env.PORT) || 3001;
  app.listen(puerto, '127.0.0.1', () => console.log(`API en http://localhost:${puerto}`));
}

export default app;
