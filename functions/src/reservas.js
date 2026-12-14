import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/https';
import { db, META_TOKEN } from './base.js';
import { linksDe, procesarMensaje } from './mensajeria.js';
import { crearOperaciones } from '../compartido/operaciones.js';

const operaciones = crearOperaciones({
  db,
  FieldValue,
  Timestamp,
  fallar: (codigo, mensaje) => new HttpsError(codigo, mensaje),
  linksDe,
  enviarAhora: procesarMensaje
});

const opciones = { cors: true, enforceAppCheck: false };
const llamable = (nombre, extra = {}) => onCall({ ...opciones, ...extra }, (req) => operaciones[nombre](req.data ?? {}, req.auth));

export const reservar = llamable('reservar');
export const verTurno = llamable('verTurno');
export const cambiarTurno = llamable('cambiarTurno');
export const cancelarTurno = llamable('cancelarTurno');
export const reintentarMensaje = llamable('reintentarMensaje', { secrets: [META_TOKEN] });
