import { createHash } from 'node:crypto';
import { AJUSTES, AJUSTE_DE, rutaDeNovedad, textoDeNovedad } from './novedades.js';
import { linkWhatsApp } from './telefono.js';

const SERVICIOS = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)$/;
const CLAVE = /^[A-Za-z0-9_-]{16,200}$/;
const MAXIMO = 30;
const UN_DIA = 24 * 3600;
const DADO_DE_BAJA = [404, 410];

const idDe = (endpoint) => createHash('sha256').update(endpoint).digest('hex').slice(0, 40);
const ajustesDe = (a) => Object.fromEntries(Object.keys(AJUSTES).map((k) => [k, a?.[k] !== false]));

export function crearPush({ db, FieldValue, fallar, webpush, contacto }) {
  let claves = null;

  async function leerClaves() {
    const ref = db.doc('sistema/push');
    const guardadas = (await ref.get()).data();
    if (guardadas?.publica) return guardadas;
    const nuevas = webpush.generateVAPIDKeys();
    return db.runTransaction(async (tx) => {
      const otra = (await tx.get(ref)).data();
      if (otra?.publica) return otra;
      const datos = { publica: nuevas.publicKey, privada: nuevas.privateKey };
      tx.set(ref, { ...datos, creado: FieldValue.serverTimestamp() });
      return datos;
    });
  }

  function pedirClaves() {
    claves ??= leerClaves().catch((e) => {
      claves = null;
      throw e;
    });
    return claves;
  }

  async function esDelEquipo(uid, negocioId) {
    const perfil = uid ? (await db.doc(`usuarios/${uid}`).get()).data() : null;
    return Boolean(perfil) && (perfil.negocioId === negocioId || perfil.rol === 'admin');
  }

  async function preparar(d, quien) {
    const negocioId = String(d.negocioId ?? '');
    if (!negocioId || negocioId.includes('/')) throw fallar('invalid-argument', 'Revisá el negocio');
    if (!(await esDelEquipo(quien?.uid, negocioId))) throw fallar('permission-denied', 'No tenés acceso a este negocio');
    let url = null;
    try {
      url = new URL(String(d.endpoint ?? ''));
    } catch {
      url = null;
    }
    if (url?.protocol !== 'https:' || !SERVICIOS.test(url.hostname) || url.href.length > 1000) {
      throw fallar('invalid-argument', 'Este navegador no puede recibir avisos');
    }
    const equipos = db.collection(`negocios/${negocioId}/dispositivos`);
    return { negocioId, endpoint: url.href, equipos, ref: equipos.doc(idDe(url.href)) };
  }

  async function mandar(ref, dispositivo, mensaje) {
    const { publica, privada } = await pedirClaves();
    try {
      await webpush.sendNotification({ endpoint: dispositivo.endpoint, keys: dispositivo.claves }, JSON.stringify(mensaje), {
        vapidDetails: { subject: contacto, publicKey: publica, privateKey: privada },
        TTL: UN_DIA,
        urgency: 'high',
        timeout: 5000
      });
      return true;
    } catch (e) {
      if (DADO_DE_BAJA.includes(e.statusCode)) await ref.delete();
      else console.error('push', e.statusCode ?? '', String(e.message).slice(0, 200));
      return false;
    }
  }

  async function notificar(negocio, tipo, turnoId, turno, antes) {
    const guardados = (await db.collection(`negocios/${negocio.id}/dispositivos`).get()).docs;
    const interesados = guardados.map((d) => ({ ref: d.ref, ...d.data() })).filter((d) => d.ajustes?.[AJUSTE_DE[tipo]]);
    if (!interesados.length) return 0;

    const personas = [...new Set(interesados.map((d) => d.uid))];
    const conAcceso = new Set((await Promise.all(personas.map(async (uid) => ((await esDelEquipo(uid, negocio.id)) ? uid : null)))).filter(Boolean));
    const { titulo, detalle } = textoDeNovedad(tipo, turno, antes);
    const mensaje = {
      tipo,
      titulo,
      detalle,
      // Las transferencias por confirmar están en el inicio del panel: todavía no son un turno de la agenda.
      url: tipo === 'transferencia' ? `/${negocio.id}/panel` : rutaDeNovedad(negocio.id, turnoId, turno.fecha, tipo === 'cancelacion'),
      whatsapp: linkWhatsApp(turno.clienteId),
      etiqueta: `turno-${turnoId}`,
      icono: `/api/app/${negocio.id}/icono-192.png`
    };
    const envios = await Promise.all(
      interesados.map(async (d) => {
        if (conAcceso.has(d.uid)) return mandar(d.ref, d, mensaje);
        await d.ref.delete();
        return false;
      })
    );
    return envios.filter(Boolean).length;
  }

  const operaciones = {
    async claveDeAvisos() {
      return { clave: (await pedirClaves()).publica };
    },

    async guardarDispositivo(d, quien) {
      const { equipos, ref, endpoint } = await preparar(d, quien);
      const { p256dh, auth } = d.claves ?? {};
      if (!CLAVE.test(p256dh ?? '') || !CLAVE.test(auth ?? '')) throw fallar('invalid-argument', 'Este navegador no puede recibir avisos');
      const previo = await ref.get();
      if (!previo.exists && (await equipos.get()).docs.length >= MAXIMO) {
        throw fallar('resource-exhausted', `Ya hay ${MAXIMO} dispositivos con avisos. Apagalos en alguno para sumar otro.`);
      }
      const ajustes = ajustesDe(d.ajustes);
      await ref.set({
        uid: quien.uid,
        endpoint,
        claves: { p256dh, auth },
        ajustes,
        nombre: String(d.nombre ?? '').slice(0, 60),
        actualizado: FieldValue.serverTimestamp()
      });
      return { ajustes };
    },

    async quitarDispositivo(d, quien) {
      const { ref } = await preparar(d, quien);
      await ref.delete();
      return { ok: true };
    },

    async probarDispositivo(d, quien) {
      const { negocioId, ref } = await preparar(d, quien);
      const snap = await ref.get();
      if (!snap.exists) throw fallar('failed-precondition', 'Este dispositivo no tiene los avisos prendidos');
      const llego = await mandar(ref, snap.data(), {
        tipo: 'prueba',
        titulo: 'Los avisos funcionan',
        detalle: 'Así te va a llegar cada reserva, cambio o cancelación.',
        url: `/${negocioId}/panel`,
        etiqueta: 'prueba',
        icono: `/api/app/${negocioId}/icono-192.png`
      });
      if (!llego) throw fallar('failed-precondition', 'No pudimos mandar el aviso. Apagalos, volvé a prenderlos y probá otra vez.');
      return { ok: true };
    }
  };

  return { notificar, operaciones };
}
