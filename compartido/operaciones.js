// Las operaciones que llaman la web y el panel. Las sirven Vercel (api/) o las Cloud Functions.
import { timingSafeEqual } from 'node:crypto';
import { cambiosAlCobrar, cambiosAlQuitar } from './cobros.js';
import { ahoraEn } from './fechas.js';
import { enviaAviso } from './mensajes.js';
import { permite } from './planes.js';
import { crearReservas } from './reservas.js';

// enviarAhora(ref, negocio) es para quien puede mandar por la API de Meta; sin eso el mensaje queda en la cola.
export function crearOperaciones({ db, FieldValue, Timestamp, fallar, linksDe, enviarAhora, notificar }) {
  const reservas = crearReservas({ db, FieldValue, Timestamp, fallar, linksDe, notificar });

  function texto(valor, max, campo) {
    const limpio = String(valor ?? '').trim().replace(/\s+/g, ' ');
    if (!limpio) throw fallar('invalid-argument', `Falta ${campo}`);
    if (limpio.length > max) throw fallar('invalid-argument', `${campo} es demasiado largo`);
    return limpio;
  }

  // Un id con "/" apuntaría a otro documento de la base.
  function identificador(valor, max, campo) {
    const id = texto(valor, max, campo);
    if (id.includes('/')) throw fallar('invalid-argument', `Revisá ${campo}`);
    return id;
  }

  async function leerNegocio(valor) {
    const snap = await db.collection('negocios').doc(identificador(valor, 80, 'el negocio')).get();
    if (!snap.exists) throw fallar('not-found', 'No encontramos ese negocio');
    return { id: snap.id, ...snap.data() };
  }

  async function esEquipo(auth, negocioId) {
    if (!auth?.uid) return false;
    const snap = await db.doc(`usuarios/${auth.uid}`).get();
    return snap.exists && (snap.data().negocioId === negocioId || snap.data().rol === 'admin');
  }

  function tokenValido(guardado, recibido) {
    if (typeof recibido !== 'string' || !guardado) return false;
    const a = Buffer.from(guardado);
    const b = Buffer.from(recibido);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  async function autorizar(d, auth, negocio) {
    const ref = db.doc(`negocios/${negocio.id}/turnos/${identificador(d.turnoId, 60, 'el turno')}`);
    const snap = await ref.get();
    if (!snap.exists) throw fallar('not-found', 'No encontramos ese turno');
    const staff = await esEquipo(auth, negocio.id);
    if (!staff && !tokenValido(snap.data().token, d.token)) throw fallar('permission-denied', 'El link no es válido');
    return { ref, turno: snap.data(), staff };
  }

  function datosPublicos(negocio, id, t) {
    return {
      id,
      negocioId: negocio.id,
      estado: t.estado,
      servicioId: t.servicioId,
      servicioNombre: t.servicioNombre,
      personaId: t.personaId,
      personaNombre: t.personaNombre,
      fecha: t.fecha,
      hora: t.hora,
      duracion: t.duracion,
      mostrarDuracion: t.mostrarDuracion !== false,
      cliente: { nombre: t.cliente.nombre },
      extra: t.cliente.extra ?? null
    };
  }

  async function reservar(d, auth) {
    const negocio = await leerNegocio(d.negocioId);
    const staff = await esEquipo(auth, negocio.id);
    const { turnoId, turno, token } = await reservas.crearTurno(negocio, d, { staff });
    return { ...datosPublicos(negocio, turnoId, turno), token, link: linksDe(negocio, turnoId, token).link };
  }

  async function verTurno(d, auth) {
    const negocio = await leerNegocio(d.negocioId);
    const { turno } = await autorizar(d, auth, negocio);
    const margen = (negocio.reservas?.cambiosHastaMin ?? 120) * 60000;
    return {
      ...datosPublicos(negocio, d.turnoId, turno),
      modificable: turno.estado === 'confirmado' && turno.inicio.toMillis() - Date.now() >= margen
    };
  }

  async function cambiarTurno(d, auth) {
    const negocio = await leerNegocio(d.negocioId);
    const { ref, turno, staff } = await autorizar(d, auth, negocio);
    const actualizado = await reservas.cambiarTurno(negocio, ref, turno, { fecha: d.fecha, hora: d.hora, personaId: d.personaId }, { staff });
    return datosPublicos(negocio, ref.id, actualizado);
  }

  async function cancelarTurno(d, auth) {
    const negocio = await leerNegocio(d.negocioId);
    const { ref, turno, staff } = await autorizar(d, auth, negocio);
    await reservas.cancelarTurno(negocio, ref, turno, { staff, motivo: d.motivo, avisar: d.avisar !== false });
    return { ok: true };
  }

  async function reintentarMensaje(d, auth) {
    const negocioId = identificador(d.negocioId, 80, 'el negocio');
    if (!(await esEquipo(auth, negocioId))) throw fallar('permission-denied', 'No tenés acceso a este negocio');
    const ref = db.doc(`negocios/${negocioId}/mensajes/${identificador(d.mensajeId, 60, 'el mensaje')}`);
    const snap = await ref.get();
    if (!snap.exists) throw fallar('not-found', 'No encontramos ese mensaje');
    if (!['fallido', 'vencido', 'cancelado'].includes(snap.data().estado)) {
      throw fallar('failed-precondition', 'Ese mensaje no está para reintentar');
    }
    const negocio = await leerNegocio(negocioId);
    if (!enviaAviso(negocio, snap.data().tipo)) throw fallar('failed-precondition', 'Ese aviso está apagado. Prendelo en WhatsApp para mandarlo.');
    await ref.update({ estado: 'pendiente', intentos: 0, error: null, proximoIntento: Timestamp.now(), vence: null, reintentadoEn: FieldValue.serverTimestamp() });
    if (snap.data().via === 'meta' && enviarAhora) await enviarAhora(ref, negocio);
    return { estado: (await ref.get()).data().estado };
  }

  async function turnoDelEquipo(d, auth) {
    const negocio = await leerNegocio(d.negocioId);
    if (!(await esEquipo(auth, negocio.id))) throw fallar('permission-denied', 'No tenés acceso a este negocio');
    const ref = db.doc(`negocios/${negocio.id}/turnos/${identificador(d.turnoId, 60, 'el turno')}`);
    const conTurno = (hacer) =>
      db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) throw fallar('not-found', 'No encontramos ese turno');
        tx.update(ref, hacer(snap.data()));
      });
    return { negocio, conTurno };
  }

  async function cobrarTurno(d, auth) {
    const { negocio, conTurno } = await turnoDelEquipo(d, auth);
    if (!permite(negocio, 'caja')) throw fallar('failed-precondition', 'La caja viene con el plan Pro');
    const repone = d.cuando != null;
    const cuando = repone ? Number(d.cuando) : Date.now();
    if (!(cuando > 0 && cuando <= Date.now())) throw fallar('invalid-argument', 'Revisá la fecha del cobro');
    await conTurno((turno) => cambiosAlCobrar(turno, d, { ahora: ahoraEn(negocio.zonaHoraria), cuando: Timestamp.fromDate(new Date(cuando)), repone, fallar }));
    return { ok: true };
  }

  async function quitarCobro(d, auth) {
    const { conTurno } = await turnoDelEquipo(d, auth);
    await conTurno(() => cambiosAlQuitar(d.tipo));
    return { ok: true };
  }

  return { reservar, verTurno, cambiarTurno, cancelarTurno, reintentarMensaje, cobrarTurno, quitarCobro };
}
