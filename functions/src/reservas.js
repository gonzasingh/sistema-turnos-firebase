import { randomBytes, timingSafeEqual } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/https';
import { db, esEquipo, leerNegocio, texto, validarFechaHora } from './base.js';
import { encolarAvisos, cancelarPendientes, linksDe } from './mensajeria.js';
import {
  atiendeEnHorario,
  bloques,
  claveOcupado,
  estaBloqueado,
  personasPara,
  primerMinutoReservable
} from '../compartido/agenda.js';
import { ahoraEn, instante, sumarDias } from '../compartido/fechas.js';
import { normalizarTelefono } from '../compartido/telefono.js';

const opciones = { cors: true, enforceAppCheck: false };

async function cargarAgenda(negocioId, fecha) {
  const base = db.collection('negocios').doc(negocioId);
  const [servicios, equipo, bloqueos] = await Promise.all([
    base.collection('servicios').get(),
    base.collection('equipo').get(),
    base.collection('bloqueos').where('hasta', '>=', fecha).get()
  ]);
  return {
    servicios: servicios.docs.map((d) => ({ id: d.id, ...d.data() })),
    equipo: equipo.docs.map((d) => ({ id: d.id, ...d.data() })),
    bloqueos: bloqueos.docs.map((d) => d.data())
  };
}

function controlarVentanaDeReserva(negocio, fecha, hora, staff) {
  if (staff) return;
  const hoy = ahoraEn(negocio.zonaHoraria).fecha;
  const limite = sumarDias(hoy, negocio.reservas?.diasVista ?? 30);
  if (fecha > limite) throw new HttpsError('failed-precondition', 'Todavía no se puede reservar para esa fecha');
  if (hora < primerMinutoReservable(fecha, negocio)) {
    throw new HttpsError('failed-precondition', 'Ese horario ya pasó o está demasiado cerca');
  }
}

function tokenValido(guardado, recibido) {
  if (typeof recibido !== 'string' || !guardado) return false;
  const a = Buffer.from(guardado);
  const b = Buffer.from(recibido);
  return a.length === b.length && timingSafeEqual(a, b);
}

function candidatosPara({ servicio, equipo, bloqueos, personaId, fecha, hora }) {
  const fin = hora + servicio.duracion;
  const posibles = personasPara(servicio, equipo).filter(
    (p) => atiendeEnHorario(p, fecha, hora, fin) && !estaBloqueado(bloqueos, p.id, fecha, hora, fin)
  );
  if (personaId && personaId !== 'cualquiera') return posibles.filter((p) => p.id === personaId);
  return posibles;
}

async function cargaDelDia(negocioId, fecha) {
  const snap = await db
    .collection(`negocios/${negocioId}/turnos`)
    .where('fecha', '==', fecha)
    .where('estado', '==', 'confirmado')
    .get();
  const carga = {};
  snap.docs.forEach((d) => {
    const { personaId, duracion } = d.data();
    carga[personaId] = (carga[personaId] ?? 0) + duracion;
  });
  return carga;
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
    cliente: { nombre: t.cliente.nombre },
    extra: t.cliente.extra ?? null
  };
}

export const reservar = onCall(opciones, async (req) => {
  const d = req.data ?? {};
  const negocio = await leerNegocio(texto(d.negocioId, 80, 'el negocio'));
  validarFechaHora(d.fecha, d.hora);
  const staff = await esEquipo(req.auth, negocio.id);
  controlarVentanaDeReserva(negocio, d.fecha, d.hora, staff);

  const nombre = texto(d.cliente?.nombre, 80, 'tu nombre');
  const telefono = normalizarTelefono(d.cliente?.telefono, negocio.pais ?? '54');
  if (!telefono) throw new HttpsError('invalid-argument', 'Revisá el número de WhatsApp');
  const extra = negocio.campoExtra
    ? negocio.campoExtra.obligatorio
      ? texto(d.cliente?.extra, 120, negocio.campoExtra.etiqueta.toLowerCase())
      : String(d.cliente?.extra ?? '').trim().slice(0, 120) || null
    : null;

  const { servicios, equipo, bloqueos } = await cargarAgenda(negocio.id, d.fecha);
  const servicio = servicios.find((s) => s.id === d.servicioId && s.activo !== false);
  if (!servicio) throw new HttpsError('not-found', 'Ese servicio ya no está disponible');

  const candidatos = candidatosPara({ servicio, equipo, bloqueos, personaId: d.personaId, fecha: d.fecha, hora: d.hora });
  if (!candidatos.length) throw new HttpsError('failed-precondition', 'Ese horario ya no está disponible');

  if (!staff) {
    const max = negocio.reservas?.maxActivosPorCliente ?? 3;
    const hoy = ahoraEn(negocio.zonaHoraria).fecha;
    const activos = await db
      .collection(`negocios/${negocio.id}/turnos`)
      .where('clienteId', '==', telefono)
      .where('estado', '==', 'confirmado')
      .get();
    if (activos.docs.filter((x) => x.data().fecha >= hoy).length >= max) {
      throw new HttpsError('resource-exhausted', `Ya tenés ${max} turnos pendientes. Cancelá alguno para sacar otro.`);
    }
  }

  const carga = await cargaDelDia(negocio.id, d.fecha);
  candidatos.sort((a, b) => (carga[a.id] ?? 0) - (carga[b.id] ?? 0));

  const base = db.collection('negocios').doc(negocio.id);
  const turnoRef = base.collection('turnos').doc();
  const token = randomBytes(18).toString('base64url');
  const minutos = bloques(d.hora, servicio.duracion);

  const resultado = await db.runTransaction(async (tx) => {
    const refsPorPersona = candidatos.map((p) => minutos.map((m) => base.collection('ocupados').doc(claveOcupado(p.id, d.fecha, m))));
    const snaps = await tx.getAll(...refsPorPersona.flat());
    let i = 0;
    const libre = candidatos.findIndex((_, idx) => {
      const tramo = snaps.slice(i, i + minutos.length);
      i += minutos.length;
      return tramo.every((s) => !s.exists);
    });
    if (libre === -1) throw new HttpsError('already-exists', 'Alguien reservó ese horario recién. Elegí otro.');

    const persona = candidatos[libre];
    const inicio = instante(d.fecha, d.hora, negocio.zonaHoraria);
    const turno = {
      servicioId: servicio.id,
      servicioNombre: servicio.nombre,
      duracion: servicio.duracion,
      precio: servicio.precio ?? null,
      personaId: persona.id,
      personaNombre: persona.nombre,
      eligioCualquiera: d.personaId === 'cualquiera',
      fecha: d.fecha,
      hora: d.hora,
      inicio: Timestamp.fromDate(inicio),
      clienteId: telefono,
      cliente: { nombre, telefono, extra },
      estado: 'confirmado',
      origen: staff ? 'panel' : 'web',
      visto: staff,
      token,
      creado: FieldValue.serverTimestamp()
    };

    refsPorPersona[libre].forEach((ref, k) =>
      tx.create(ref, { personaId: persona.id, fecha: d.fecha, min: minutos[k], turnoId: turnoRef.id })
    );
    tx.create(turnoRef, turno);
    tx.set(
      base.collection('clientes').doc(telefono),
      {
        nombre,
        telefono,
        extra,
        turnos: FieldValue.increment(1),
        ultimoTurno: d.fecha,
        actualizado: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    encolarAvisos(tx, { negocio, turno, turnoId: turnoRef.id, tipoInicial: 'confirmacion' });
    return { persona, turno };
  });

  return {
    ...datosPublicos(negocio, turnoRef.id, resultado.turno),
    token,
    link: linksDe(negocio, turnoRef.id, token).link
  };
});

async function autorizar(req, negocio, turnoId) {
  const ref = db.doc(`negocios/${negocio.id}/turnos/${texto(turnoId, 60, 'el turno')}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', 'No encontramos ese turno');
  const staff = await esEquipo(req.auth, negocio.id);
  if (!staff && !tokenValido(snap.data().token, req.data?.token)) {
    throw new HttpsError('permission-denied', 'El link no es válido');
  }
  return { ref, turno: snap.data(), staff };
}

function controlarPlazoDeCambio(negocio, turno, staff) {
  if (staff) return;
  const margen = (negocio.reservas?.cambiosHastaMin ?? 120) * 60000;
  if (turno.inicio.toMillis() - Date.now() < margen) {
    const horas = Math.round((negocio.reservas?.cambiosHastaMin ?? 120) / 60);
    throw new HttpsError('failed-precondition', `Los cambios se hacen hasta ${horas} h antes. Escribile al negocio por WhatsApp.`);
  }
}

export const verTurno = onCall(opciones, async (req) => {
  const negocio = await leerNegocio(texto(req.data?.negocioId, 80, 'el negocio'));
  const { turno } = await autorizar(req, negocio, req.data?.turnoId);
  const margen = (negocio.reservas?.cambiosHastaMin ?? 120) * 60000;
  return {
    ...datosPublicos(negocio, req.data.turnoId, turno),
    modificable: turno.estado === 'confirmado' && turno.inicio.toMillis() - Date.now() >= margen
  };
});

export const cambiarTurno = onCall(opciones, async (req) => {
  const d = req.data ?? {};
  const negocio = await leerNegocio(texto(d.negocioId, 80, 'el negocio'));
  const { ref, turno, staff } = await autorizar(req, negocio, d.turnoId);
  if (turno.estado !== 'confirmado') throw new HttpsError('failed-precondition', 'Este turno ya no se puede cambiar');
  controlarPlazoDeCambio(negocio, turno, staff);
  validarFechaHora(d.fecha, d.hora);
  controlarVentanaDeReserva(negocio, d.fecha, d.hora, staff);

  const { servicios, equipo, bloqueos } = await cargarAgenda(negocio.id, d.fecha);
  const servicio = servicios.find((s) => s.id === turno.servicioId) ?? { id: turno.servicioId, duracion: turno.duracion };
  servicio.duracion = turno.duracion;
  const candidatos = candidatosPara({ servicio, equipo, bloqueos, personaId: d.personaId ?? turno.personaId, fecha: d.fecha, hora: d.hora });
  if (!candidatos.length) throw new HttpsError('failed-precondition', 'Ese horario no está disponible');

  const base = db.collection('negocios').doc(negocio.id);
  const viejas = bloques(turno.hora, turno.duracion).map((m) => claveOcupado(turno.personaId, turno.fecha, m));
  const minutos = bloques(d.hora, turno.duracion);

  const actualizado = await db.runTransaction(async (tx) => {
    const fresco = await tx.get(ref);
    if (fresco.data().estado !== 'confirmado') throw new HttpsError('failed-precondition', 'Este turno ya no se puede cambiar');
    const refsPorPersona = candidatos.map((p) => minutos.map((m) => base.collection('ocupados').doc(claveOcupado(p.id, d.fecha, m))));
    const snaps = await tx.getAll(...refsPorPersona.flat());
    let i = 0;
    const libre = candidatos.findIndex(() => {
      const tramo = snaps.slice(i, i + minutos.length);
      i += minutos.length;
      return tramo.every((s) => !s.exists || s.data().turnoId === ref.id);
    });
    if (libre === -1) throw new HttpsError('already-exists', 'Ese horario se acaba de ocupar. Elegí otro.');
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
      visto: staff
    };
    tx.update(ref, cambios);
    aplicarCancelacion();
    const turnoNuevo = { ...turno, ...cambios };
    encolarAvisos(tx, { negocio, turno: turnoNuevo, turnoId: ref.id, tipoInicial: 'cambio' });
    return turnoNuevo;
  });

  return datosPublicos(negocio, ref.id, actualizado);
});

export const cancelarTurno = onCall(opciones, async (req) => {
  const d = req.data ?? {};
  const negocio = await leerNegocio(texto(d.negocioId, 80, 'el negocio'));
  const { ref, turno, staff } = await autorizar(req, negocio, d.turnoId);
  if (turno.estado !== 'confirmado') throw new HttpsError('failed-precondition', 'Este turno ya estaba cancelado');
  controlarPlazoDeCambio(negocio, turno, staff);
  const base = db.collection('negocios').doc(negocio.id);

  await db.runTransaction(async (tx) => {
    const fresco = await tx.get(ref);
    if (fresco.data().estado !== 'confirmado') throw new HttpsError('failed-precondition', 'Este turno ya estaba cancelado');
    const aplicarCancelacion = await cancelarPendientes(tx, negocio.id, ref.id);
    bloques(turno.hora, turno.duracion).forEach((m) =>
      tx.delete(base.collection('ocupados').doc(claveOcupado(turno.personaId, turno.fecha, m)))
    );
    tx.update(ref, {
      estado: 'cancelado',
      canceladoPor: staff ? 'negocio' : 'cliente',
      motivo: String(d.motivo ?? '').slice(0, 200) || null,
      canceladoEn: FieldValue.serverTimestamp(),
      visto: staff
    });
    tx.set(base.collection('clientes').doc(turno.clienteId), { cancelados: FieldValue.increment(1) }, { merge: true });
    aplicarCancelacion();
    if (d.avisar !== false) encolarAvisos(tx, { negocio, turno, turnoId: ref.id, tipoInicial: 'cancelacion' });
  });

  return { ok: true };
});
