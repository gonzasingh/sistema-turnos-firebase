import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/https';
import * as webpush from 'web-push';
import { db, META_TOKEN } from './base.js';
import { linksDe, procesarMensaje } from './mensajeria.js';
import { crearOperaciones } from '../compartido/operaciones.js';
import { crearPush } from '../compartido/push.js';

const fallar = (codigo, mensaje) => new HttpsError(codigo, mensaje);
const push = crearPush({ db, FieldValue, fallar, webpush, contacto: 'https://sa-turno.vercel.app' });
const operaciones = { ...crearOperaciones({ db, FieldValue, Timestamp, fallar, linksDe, notificar: push.notificar, enviarAhora: procesarMensaje }), ...push.operaciones };

const opciones = { cors: true, enforceAppCheck: false };
const llamable = (nombre, extra = {}) => onCall({ ...opciones, ...extra }, (req) => operaciones[nombre](req.data ?? {}, req.auth));

export const reservar = llamable('reservar');
export const verTurno = llamable('verTurno');
export const cambiarTurno = llamable('cambiarTurno');
export const cancelarTurno = llamable('cancelarTurno');
export const avisarTransferencia = llamable('avisarTransferencia');
export const confirmarTransferencia = llamable('confirmarTransferencia');
export const corregirNeto = llamable('corregirNeto');
export const reintentarMensaje = llamable('reintentarMensaje', { secrets: [META_TOKEN] });
export const borrarRegistros = llamable('borrarRegistros');
export const cobrarTurno = llamable('cobrarTurno');
export const quitarCobro = llamable('quitarCobro');
export const claveDeAvisos = llamable('claveDeAvisos');
export const guardarDispositivo = llamable('guardarDispositivo');
export const quitarDispositivo = llamable('quitarDispositivo');
export const probarDispositivo = llamable('probarDispositivo');
