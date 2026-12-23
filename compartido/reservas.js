// Reglas de reserva que usan las Cloud Functions y el servicio de WhatsApp Web.
// Reciben la base y los tipos de firebase-admin porque compartido/ no tiene dependencias propias.
import { randomBytes } from 'node:crypto';
import { atiendeEnHorario, bloques, claveOcupado, estaBloqueado, personasPara, primerMinutoReservable } from './agenda.js';
import { ahoraEn, duracionTexto, instante, sumarDias } from './fechas.js';
import { armarMensaje, enviaAviso, plantillaDe, recordatoriosPara, viaDe } from './mensajes.js';
import { mesDe, serviciosEnPlan, topeTurnosMes } from './planes.js';
import { normalizarTelefono } from './telefono.js';

export function candidatosPara({ servicio, equipo, bloqueos, personaId, fecha, hora }) {
  const fin = hora + servicio.duracion;
  const posibles = personasPara(servicio, equipo).filter(
    (p) => atiendeEnHorario(p, fecha, hora, fin) && !estaBloqueado(bloqueos, p.id, fecha, hora, fin)
  );
  if (personaId && personaId !== 'cualquiera') return posibles.filter((p) => p.id === personaId);
  return posibles;
}

// fallar(codigo, mensaje) devuelve el error a lanzar.
// linksDe(negocio, turnoId, token, telefono) devuelve { link, linkReservas, linkMapa }; con link null los mensajes piden responder por chat.
export function crearReservas({ db, FieldValue, Timestamp, fallar, linksDe, notificar = null }) {
  const negocioRef = (negocioId) => db.collection('negocios').doc(negocioId);

  async function contarAlNegocio(negocio, ...novedad) {
    try {
      await notificar?.(negocio, ...novedad);
    } catch (e) {
      console.error('notificar', e);
    }
  }

  function texto(valor, max, campo) {
    const limpio = String(valor ?? '').trim().replace(/\s+/g, ' ');
    if (!limpio) throw fallar('invalid-argument', `Falta ${campo}`);
    if (limpio.length > max) throw fallar('invalid-argument', `${campo} es demasiado largo`);
    return limpio;
  }

  function validarFechaHora(fecha, hora) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha ?? '')) throw fallar('invalid-argument', 'Fecha inválida');
    if (!Number.isInteger(hora) || hora < 0 || hora >= 1440 || hora % 15) throw fallar('invalid-argument', 'Horario inválido');
  }

  async function cargarAgenda(negocioId, fecha) {
    const base = negocioRef(negocioId);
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

  function controlarVentana(negocio, fecha, hora, staff) {
    if (staff) return;
    const hoy = ahoraEn(negocio.zonaHoraria).fecha;
    const limite = sumarDias(hoy, negocio.reservas?.diasVista ?? 30);
    if (fecha > limite) throw fallar('failed-precondition', 'Todavía no se puede reservar para esa fecha');
    if (hora < primerMinutoReservable(fecha, negocio)) {
      throw fallar('failed-precondition', 'Ese horario ya pasó o está demasiado cerca');
    }
  }

  function controlarPlazoDeCambio(negocio, turno, staff) {
    if (staff) return;
    const minutos = negocio.reservas?.cambiosHastaMin ?? 120;
    if (turno.inicio.toMillis() - Date.now() < minutos * 60000) {
      throw fallar('failed-precondition', minutos ? `Los cambios se hacen hasta ${duracionTexto(minutos)} antes. Escribile al negocio por WhatsApp.` : 'Ese turno ya empezó');
    }
  }

  // Los cancelados no cuentan: el tope es de turnos que se atienden.
  async function controlarTopeMensual(negocio, fecha, staff) {
    const tope = topeTurnosMes(negocio);
    if (tope === null) return;
    const { desde, hasta } = mesDe(fecha);
    const snap = await db.collection(`negocios/${negocio.id}/turnos`).where('fecha', '>=', desde).where('fecha', '<', hasta).get();
    if (snap.docs.filter((x) => x.data().estado !== 'cancelado').length < tope) return;
    throw fallar(
      'resource-exhausted',
      staff ? `Ese mes ya tiene los ${tope} turnos del plan Básico. Con el Pro no hay tope.` : 'Ese mes ya no quedan turnos para reservar online. Escribile al negocio por WhatsApp.'
    );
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

  function documentoMensaje({ negocio, turno, turnoId, tipo, enviarEn }) {
    const via = viaDe(negocio);
    if (!via) return null;
    const { link, linkReservas, linkMapa } = linksDe(negocio, turnoId, turno.token, turno.clienteId);
    const hoy = ahoraEn(negocio.zonaHoraria).fecha;
    const { texto: cuerpo, parametros, boton } = armarMensaje(tipo, { negocio, turno, link, linkReservas, linkMapa, hoy });
    const plantilla = link ? plantillaDe(tipo) : null;
    return {
      turnoId,
      tipo,
      via,
      telefono: turno.clienteId,
      nombre: turno.cliente.nombre,
      texto: cuerpo,
      boton,
      plantilla: plantilla ? { nombre: plantilla.nombre, idioma: negocio.whatsapp?.idioma ?? 'es_AR', parametros } : null,
      estado: 'pendiente',
      intentos: 0,
      enviarEn: Timestamp.fromDate(enviarEn),
      proximoIntento: Timestamp.fromDate(enviarEn),
      vence: turno.inicio,
      creado: FieldValue.serverTimestamp(),
      error: null,
      enviadoEn: null,
      idExterno: null
    };
  }

  function encolarAvisos(tx, { negocio, turno, turnoId, tipoInicial }) {
    const col = db.collection(`negocios/${negocio.id}/mensajes`);
    const ahora = new Date();
    const lista = [{ tipo: tipoInicial, enviarEn: ahora }];
    if (tipoInicial !== 'cancelacion') lista.push(...recordatoriosPara(turno.inicio.toDate(), ahora));
    for (const { tipo, enviarEn } of lista) {
      if (!enviaAviso(negocio, tipo)) continue;
      const doc = documentoMensaje({ negocio, turno, turnoId, tipo, enviarEn });
      if (doc) tx.create(col.doc(), doc);
    }
  }

  async function cancelarPendientes(tx, negocioId, turnoId) {
    const snap = await tx.get(
      db.collection(`negocios/${negocioId}/mensajes`).where('turnoId', '==', turnoId).where('estado', '==', 'pendiente')
    );
    return () => snap.docs.forEach((d) => tx.update(d.ref, { estado: 'cancelado' }));
  }

  // origen: 'web', 'panel' o 'whatsapp' (el asistente). Solo el panel saltea las reglas de reserva.
  async function crearTurno(negocio, d, { staff = false, origen = staff ? 'panel' : 'web' } = {}) {
    if (negocio.activo === false && !staff) throw fallar('failed-precondition', 'Este turnero no está tomando reservas');
    validarFechaHora(d.fecha, d.hora);
    controlarVentana(negocio, d.fecha, d.hora, staff);

    const nombre = texto(d.cliente?.nombre, 80, 'tu nombre');
    const telefono = normalizarTelefono(d.cliente?.telefono, negocio.pais ?? '54');
    if (!telefono) throw fallar('invalid-argument', 'Revisá el número de WhatsApp');
    const extra = negocio.campoExtra
      ? negocio.campoExtra.obligatorio
        ? texto(d.cliente?.extra, 120, negocio.campoExtra.etiqueta.toLowerCase())
        : String(d.cliente?.extra ?? '').trim().slice(0, 120) || null
      : null;

    const { servicios, equipo, bloqueos } = await cargarAgenda(negocio.id, d.fecha);
    const servicio = serviciosEnPlan(negocio, servicios).find((s) => s.id === d.servicioId);
    if (!servicio) throw fallar('not-found', 'Ese servicio ya no está disponible');

    const candidatos = candidatosPara({ servicio, equipo, bloqueos, personaId: d.personaId, fecha: d.fecha, hora: d.hora });
    if (!candidatos.length) throw fallar('failed-precondition', 'Ese horario ya no está disponible');
    await controlarTopeMensual(negocio, d.fecha, staff);

    if (!staff) {
      const max = negocio.reservas?.maxActivosPorCliente ?? 3;
      const hoy = ahoraEn(negocio.zonaHoraria).fecha;
      const activos = await db
        .collection(`negocios/${negocio.id}/turnos`)
        .where('clienteId', '==', telefono)
        .where('estado', '==', 'confirmado')
        .get();
      if (activos.docs.filter((x) => x.data().fecha >= hoy).length >= max) {
        throw fallar('resource-exhausted', `Ya tenés ${max} turnos pendientes. Cancelá alguno para sacar otro.`);
      }
    }

    const carga = await cargaDelDia(negocio.id, d.fecha);
    candidatos.sort((a, b) => (carga[a.id] ?? 0) - (carga[b.id] ?? 0));

    const base = negocioRef(negocio.id);
    const turnoRef = base.collection('turnos').doc();
    const token = randomBytes(18).toString('base64url');
    const minutos = bloques(d.hora, servicio.duracion);

    const turno = await db.runTransaction(async (tx) => {
      const refsPorPersona = candidatos.map((p) => minutos.map((m) => base.collection('ocupados').doc(claveOcupado(p.id, d.fecha, m))));
      const snaps = await tx.getAll(...refsPorPersona.flat());
      let i = 0;
      const libre = candidatos.findIndex(() => {
        const tramo = snaps.slice(i, i + minutos.length);
        i += minutos.length;
        return tramo.every((s) => !s.exists);
      });
      if (libre === -1) throw fallar('already-exists', 'Alguien reservó ese horario recién. Elegí otro.');

      const persona = candidatos[libre];
      const nuevo = {
        servicioId: servicio.id,
        servicioNombre: servicio.nombre,
        duracion: servicio.duracion,
        mostrarDuracion: servicio.mostrarDuracion !== false,
        precio: servicio.precio ?? null,
        personaId: persona.id,
        personaNombre: persona.nombre,
        eligioCualquiera: d.personaId === 'cualquiera',
        fecha: d.fecha,
        hora: d.hora,
        inicio: Timestamp.fromDate(instante(d.fecha, d.hora, negocio.zonaHoraria)),
        clienteId: telefono,
        cliente: { nombre, telefono, extra },
        estado: 'confirmado',
        origen,
        visto: staff,
        token,
        creado: FieldValue.serverTimestamp()
      };

      refsPorPersona[libre].forEach((ref, k) =>
        tx.create(ref, { personaId: persona.id, fecha: d.fecha, min: minutos[k], turnoId: turnoRef.id })
      );
      tx.create(turnoRef, nuevo);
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
      encolarAvisos(tx, { negocio, turno: nuevo, turnoId: turnoRef.id, tipoInicial: 'confirmacion' });
      return nuevo;
    });

    if (!staff) await contarAlNegocio(negocio, 'nuevo', turnoRef.id, turno);
    return { turnoId: turnoRef.id, turno, token };
  }

  // d: { fecha, hora, personaId }. Sin personaId sigue con la misma persona.
  async function cambiarTurno(negocio, ref, turno, d, { staff = false } = {}) {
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

    const base = negocioRef(negocio.id);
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
        recordado: false,
        asistencia: null
      };
      tx.update(ref, cambios);
      aplicarCancelacion();
      const turnoNuevo = { ...turno, ...cambios };
      encolarAvisos(tx, { negocio, turno: turnoNuevo, turnoId: ref.id, tipoInicial: 'cambio' });
      return turnoNuevo;
    });
    if (!staff) await contarAlNegocio(negocio, 'cambio', ref.id, actualizado, { fecha: turno.fecha, hora: turno.hora });
    return actualizado;
  }

  async function cancelarTurno(negocio, ref, turno, { staff = false, motivo, avisar = true } = {}) {
    if (turno.estado !== 'confirmado') throw fallar('failed-precondition', 'Este turno ya estaba cancelado');
    controlarPlazoDeCambio(negocio, turno, staff);
    const base = negocioRef(negocio.id);

    await db.runTransaction(async (tx) => {
      const fresco = await tx.get(ref);
      if (fresco.data().estado !== 'confirmado') throw fallar('failed-precondition', 'Este turno ya estaba cancelado');
      const aplicarCancelacion = await cancelarPendientes(tx, negocio.id, ref.id);
      bloques(turno.hora, turno.duracion).forEach((m) =>
        tx.delete(base.collection('ocupados').doc(claveOcupado(turno.personaId, turno.fecha, m)))
      );
      tx.update(ref, {
        estado: 'cancelado',
        canceladoPor: staff ? 'negocio' : 'cliente',
        motivo: String(motivo ?? '').slice(0, 200) || null,
        canceladoEn: FieldValue.serverTimestamp(),
        visto: staff
      });
      tx.set(base.collection('clientes').doc(turno.clienteId), { cancelados: FieldValue.increment(1) }, { merge: true });
      aplicarCancelacion();
      if (avisar) encolarAvisos(tx, { negocio, turno, turnoId: ref.id, tipoInicial: 'cancelacion' });
    });
    if (!staff) await contarAlNegocio(negocio, 'cancelacion', ref.id, { ...turno, motivo: String(motivo ?? '').slice(0, 200) });
  }

  return { validarFechaHora, cargarAgenda, controlarVentana, controlarPlazoDeCambio, controlarTopeMensual, encolarAvisos, cancelarPendientes, crearTurno, cambiarTurno, cancelarTurno };
}
