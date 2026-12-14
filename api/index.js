import express from 'express';
import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { linkReservas, linkTurno } from '../compartido/mensajes.js';
import { crearOperaciones } from '../compartido/operaciones.js';
import { crearAdministracion } from './admin.js';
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
const todas = { ...operaciones, ...administracion, ...pedidos };

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '20kb' }));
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
