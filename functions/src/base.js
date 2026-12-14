import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { setGlobalOptions } from 'firebase-functions/options';
import { defineSecret, defineString } from 'firebase-functions/params';
import { HttpsError } from 'firebase-functions/https';

initializeApp();

export const db = getFirestore();

setGlobalOptions({ region: 'southamerica-east1', maxInstances: 10 });

export const APP_URL = defineString('APP_URL', { description: 'URL pública de la web, por ejemplo https://turnos.tudominio.com' });
export const META_GRAPH_VERSION = defineString('META_GRAPH_VERSION', { default: 'v24.0' });
export const META_TOKEN = defineSecret('META_TOKEN');
export const META_APP_SECRET = defineSecret('META_APP_SECRET');
export const META_VERIFY_TOKEN = defineSecret('META_VERIFY_TOKEN');

const negocios = new Map();

export async function leerNegocio(id) {
  const guardado = negocios.get(id);
  if (guardado && Date.now() - guardado.leido < 60000) return guardado.datos;
  const snap = await db.doc(`negocios/${id}`).get();
  if (!snap.exists) throw new HttpsError('not-found', 'No encontramos ese negocio');
  const datos = { id: snap.id, ...snap.data() };
  negocios.set(id, { datos, leido: Date.now() });
  return datos;
}

export async function negocioPorNumeroMeta(phoneNumberId) {
  const snap = await db.collection('negocios').where('whatsapp.phoneNumberId', '==', phoneNumberId).limit(1).get();
  if (snap.empty) return null;
  return { id: snap.docs[0].id, ...snap.docs[0].data() };
}

export async function esEquipo(auth, negocioId) {
  if (!auth?.uid) return false;
  const snap = await db.doc(`usuarios/${auth.uid}`).get();
  return snap.exists && snap.data().negocioId === negocioId;
}

export function texto(valor, max, campo) {
  const limpio = String(valor ?? '').trim().replace(/\s+/g, ' ');
  if (!limpio) throw new HttpsError('invalid-argument', `Falta ${campo}`);
  if (limpio.length > max) throw new HttpsError('invalid-argument', `${campo} es demasiado largo`);
  return limpio;
}

export function validarFechaHora(fecha, hora) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha ?? '')) throw new HttpsError('invalid-argument', 'Fecha inválida');
  if (!Number.isInteger(hora) || hora < 0 || hora >= 1440 || hora % 15) throw new HttpsError('invalid-argument', 'Horario inválido');
}
