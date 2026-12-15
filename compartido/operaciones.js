// Las operaciones que llaman la web y el panel. Las sirven Vercel (api/) o las Cloud Functions.
import { timingSafeEqual } from 'node:crypto';
import { bloques, claveOcupado } from './agenda.js';
import { instante } from './fechas.js';
import { enviaAviso } from './mensajes.js';
import { candidatosPara, crearReservas } from './reservas.js';

// enviarAhora(ref, negocio) es para quien puede mandar por la API de Meta; sin eso el mensaje queda en la cola.
export function crearOperaciones({ db, FieldValue, Timestamp, fallar, linksDe, enviarAhora }) {
  const reservas = crearReservas({ db, FieldValue, Timestamp, fallar, linksDe });
  const { validarFechaHora, cargarAgenda, controlarVentana, controlarPlazoDeCambio, controlarTopeMensual, encolarAvisos, cancelarPendientes } = reservas;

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
    if (turno.estado !== 'confirmado') throw fallar('failed-precondition', 'Este turno ya no se puede cambiar');
    controlarPlazoDeCambio(negocio, turno, staff);
    validarFechaHora(d.fecha, d.hora);
    controlarVentana(negocio, d.fecha, d.hora, staff);
    if (d.fecha.slice(0, 7) !== turno.fecha.slice(0, 7)) await controlarTopeMensual(negocio, d.fecha, staff);

    const { servicios, equipo, bloqueos } = await cargarAgenda(negocio.id, d.fecha);
    const servicio = servicios.find((s) => s.id === turno.servicioId) ?? { id: turno.servicioId, duracion: turno.duracion };
    servicio.duracion = turno.duracion;
    const candidatos = candidatosPara({ servicio, equipo, bloqueos, personaId: d.personaId ?? turno.personaId, fecha: d.fecha, hora: d.hora });
    if (!candidatos.length) throw fallar('failed-precondition', 'Ese horario no está disponible');

    const base = db.collection('negocios').doc(negocio.id);
    const viejas = bloques(turno.hora, turno.duracion).map((m) => claveOcupado(turno.personaId, turno.fecha, m));
    const minutos = bloques(d.hora, turno.duracion);

    const actualizado = await db.runTransaction(async (tx) => {
      const fresco = await tx.get(ref);
      if (fresco.data().estado !== 'confirmado') throw fallar('failed-precondition', 'Este turno ya no se puede cambiar');
      const refsPorPersona = candidatos.map((p) => minutos.map((m) => base.collection('ocupados').doc(claveOcupado(p.id, d.fecha, m))));
      const snaps = await tx.getAll(...refsPorPersona.flat());
      let i = 0;
      const libre = candidatos.findIndex(() => {
        const tramo = snaps.slice(i, i + minutos.length);
        i += minutos.length;
        return tramo.every((s) => !s.exists || s.data().turnoId === ref.id);
      });
      if (libre === -1) throw fallar('already-exists', 'Ese horario se acaba de ocupar. Elegí otro.');
      const aplicarCancelacion = await cancelarPendientes(tx, negocio.id, ref.id);

      const persona = candidatos[libre];
      const nuevas = new Set(refsPorPersona[libre].map((r) => r.id));
      viejas.filter((id) => !nuevas.has(id)).forEach((id) => tx.delete(base.collection('ocupados').doc(id)));
      refsPorPersona[libre].forEach((r, k) =>
        tx.set(r, { personaId: persona.id, fecha: d.fecha, min: minutos[k], turnoId: ref.id })
      );
      const cambios = {
        personaId: persona.id,
        personaNombre: persona.nombre,
        fecha: d.fecha,
        hora: d.hora,
        inicio: Timestamp.fromDate(instante(d.fecha, d.hora, negocio.zonaHoraria)),
        modificado: FieldValue.serverTimestamp(),
        modificadoPor: staff ? 'negocio' : 'cliente',
        historial: FieldValue.arrayUnion({ fecha: turno.fecha, hora: turno.hora, personaId: turno.personaId, cambiadoEn: Timestamp.now() }),
        visto: staff,
        recordado: false
      };
      tx.update(ref, cambios);
      aplicarCancelacion();
      const turnoNuevo = { ...turno, ...cambios };
      encolarAvisos(tx, { negocio, turno: turnoNuevo, turnoId: ref.id, tipoInicial: 'cambio' });
      return turnoNuevo;
    });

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

  return { reservar, verTurno, cambiarTurno, cancelarTurno, reintentarMensaje };
}
