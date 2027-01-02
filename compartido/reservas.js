// Reglas de reserva que usan las Cloud Functions y el servicio de WhatsApp Web.
// Reciben la base y los tipos de firebase-admin porque compartido/ no tiene dependencias propias.
import { randomBytes } from 'node:crypto';
import { atiendeEnHorario, bloques, claveOcupado, estaBloqueado, ocupadoVigente, personasPara, primerMinutoReservable } from './agenda.js';
import { MINUTOS_APARTADO, ajustesDeCobro, campoDelAdelanto, cobroDe, destinoDe, esTransferencia, serviciosALaVenta, transferenciasVigentes } from './cobros.js';
import { ahoraEn, duracionTexto, instante, sumarDias } from './fechas.js';
import { armarMensaje, enviaAviso, plantillaDe, recordatoriosPara, viaDe } from './mensajes.js';
import { conOpciones } from './opciones.js';
import { enMs, mesDe, topeTurnosMes } from './planes.js';
import { normalizarTelefono } from './telefono.js';

export function candidatosPara({ servicio, equipo, bloqueos, personaId, fecha, hora }) {
  const fin = hora + servicio.duracion;
  const posibles = personasPara(servicio, equipo).filter(
    (p) => atiendeEnHorario(p, fecha, hora, fin) && !estaBloqueado(bloqueos, p.id, fecha, hora, fin)
  );
  if (personaId && personaId !== 'cualquiera') return posibles.filter((p) => p.id === personaId);
  return posibles;
}

// Libre: no está tomado, es de este mismo turno, o era un horario apartado para pagar que ya venció.
const libreEn = (snap, propios, ahora) => !snap.exists || propios.has(snap.data().turnoId) || !ocupadoVigente(snap.data(), ahora);

// Lo que el panel muestra de un apartado que espera una transferencia.
const fichaDeEspera = ({ turno: t, cobro, creado, vence, avisado = null }) => ({
  fecha: t.fecha,
  hora: t.hora,
  inicio: enMs(t.inicio),
  duracion: t.duracion,
  servicioNombre: t.servicioNombre,
  personaId: t.personaId,
  personaNombre: t.personaNombre,
  clienteId: t.clienteId,
  cliente: { nombre: t.cliente.nombre },
  origen: t.origen,
  tipo: cobro.tipo,
  monto: cobro.monto,
  creado: enMs(creado),
  vence: enMs(vence),
  avisado: enMs(avisado)
});

// fallar(codigo, mensaje) devuelve el error a lanzar.
// linksDe(negocio, turnoId, token, telefono) devuelve { link, linkReservas, linkMapa }; con link null los mensajes piden responder por chat.
// cobros, si el servidor cobra con Mercado Pago: cobrar(negocio, apartado) devuelve { id, link } y devolver(negocio, adelanto) devuelve el pago.
export function crearReservas({ db, FieldValue, Timestamp, fallar, linksDe, notificar = null, cobros = null }) {
  const negocioRef = (negocioId) => db.collection('negocios').doc(negocioId);
  // Copia de los apartados que esperan una transferencia, para que el panel los vea en vivo: a los apartados no llega.
  const esperasRef = (base) => base.collection('ajustes').doc('transferencias');

  // cambios: { [turnoId]: ficha, o null para sacarla }. snap es la lectura de esperasRef en la misma transacción.
  function anotarEsperas(tx, snap, cambios) {
    const lista = Object.fromEntries(Object.entries({ ...snap.data()?.lista, ...cambios }).filter(([, x]) => x));
    tx.set(snap.ref, { lista: Object.fromEntries(transferenciasVigentes(lista).map(({ id, ...x }) => [id, x])) });
  }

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
    const elegido = serviciosALaVenta(negocio, servicios).find((s) => s.id === d.servicioId);
    if (!elegido) throw fallar('not-found', 'Ese servicio ya no está disponible');
    // opcionId es de las páginas abiertas antes de que se pudiera elegir más de una.
    const pedidas = d.opcionIds ?? d.opcionId;
    const servicio = conOpciones(elegido, pedidas);
    if (!servicio) throw pedidas?.length ? fallar('not-found', 'Lo que elegiste ya no está disponible. Elegilo de nuevo.') : fallar('invalid-argument', `Elegí una opción de ${elegido.nombre}`);

    const candidatos = candidatosPara({ servicio, equipo, bloqueos, personaId: d.personaId, fecha: d.fecha, hora: d.hora });
    if (!candidatos.length) throw fallar('failed-precondition', 'Ese horario ya no está disponible');
    await controlarTopeMensual(negocio, d.fecha, staff);
    const cobro = staff ? null : cobroDe(negocio, servicio);
    const porTransferencia = esTransferencia(cobro);
    if (cobro && !porTransferencia && !cobros) throw fallar('failed-precondition', 'Este negocio pide una seña y ahora no se puede pagar online. Escribile al negocio.');

    const base = negocioRef(negocio.id);
    // Si vuelve a reservar sin haber pagado, lo que había apartado se suelta: no le bloquea su propio horario.
    // Por transferencia se suelta solo el mismo servicio a la misma persona: puede estar por transferir dos turnos distintos.
    const seSuelta = (ap) =>
      ap.estado === 'esperando' &&
      !ap.avisado &&
      (!esTransferencia(ap.cobro) || (ap.turno.servicioId === elegido.id && ap.turno.cliente.nombre.toLowerCase() === nombre.toLowerCase()));
    const apartados = staff ? [] : (await base.collection('apartados').where('clienteId', '==', telefono).where('estado', '==', 'esperando').get()).docs;
    const previos = apartados.filter((x) => seSuelta(x.data()));

    if (!staff) {
      const max = negocio.reservas?.maxActivosPorCliente ?? 3;
      const esperando = apartados.filter((x) => !seSuelta(x.data()) && enMs(x.data().vence) > Date.now()).length;
      const hoy = ahoraEn(negocio.zonaHoraria).fecha;
      const activos = await db
        .collection(`negocios/${negocio.id}/turnos`)
        .where('clienteId', '==', telefono)
        .where('estado', '==', 'confirmado')
        .get();
      if (activos.docs.filter((x) => x.data().fecha >= hoy).length + esperando >= max) {
        throw fallar('resource-exhausted', `Ya tenés ${max} turnos pendientes. Cancelá alguno para sacar otro.`);
      }
    }

    const carga = await cargaDelDia(negocio.id, d.fecha);
    candidatos.sort((a, b) => (carga[a.id] ?? 0) - (carga[b.id] ?? 0));

    const turnoRef = base.collection('turnos').doc();
    const token = randomBytes(18).toString('base64url');
    const minutos = bloques(d.hora, servicio.duracion);

    const { turno, vence } = await db.runTransaction(async (tx) => {
      const ahora = Date.now();
      const refsPorPersona = candidatos.map((p) => minutos.map((m) => base.collection('ocupados').doc(claveOcupado(p.id, d.fecha, m))));
      const snaps = await tx.getAll(...refsPorPersona.flat());
      const anteriores = (previos.length ? await tx.getAll(...previos.map((x) => x.ref)) : []).filter((x) => x.exists && seSuelta(x.data()));
      const esperas = porTransferencia || anteriores.some((x) => esTransferencia(x.data().cobro)) ? await tx.get(esperasRef(base)) : null;
      const sueltas = Object.fromEntries(anteriores.map((x) => [x.id, null]));
      const suyos = anteriores.length ? await tx.getAll(...anteriores.flatMap((x) => x.data().ocupados.map((id) => base.collection('ocupados').doc(id)))) : [];
      const propios = new Set(anteriores.map((x) => x.id));
      let i = 0;
      const libre = candidatos.findIndex(() => {
        const tramo = snaps.slice(i, i + minutos.length);
        i += minutos.length;
        return tramo.every((s) => libreEn(s, propios, ahora));
      });
      if (libre === -1) throw fallar('already-exists', 'Alguien reservó ese horario recién. Elegí otro.');

      const usados = new Set(refsPorPersona[libre].map((r) => r.id));
      suyos.filter((x) => x.exists && propios.has(x.data().turnoId) && !usados.has(x.id)).forEach((x) => tx.delete(x.ref));
      anteriores.forEach((x) => tx.update(x.ref, { estado: 'reemplazado', soltado: FieldValue.serverTimestamp() }));

      const persona = candidatos[libre];
      const nuevo = {
        servicioId: servicio.id,
        servicioNombre: servicio.nombre,
        ...(servicio.elegidas ? { opciones: servicio.elegidas } : {}),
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
        token
      };

      if (cobro) {
        const hasta = porTransferencia ? Math.min(ahora + ajustesDeCobro(negocio).espera * 60000, nuevo.inicio.toMillis()) : ahora + MINUTOS_APARTADO * 60000;
        refsPorPersona[libre].forEach((ref, k) => tx.set(ref, { personaId: persona.id, fecha: d.fecha, min: minutos[k], turnoId: turnoRef.id, vence: hasta }));
        tx.set(base.collection('apartados').doc(turnoRef.id), {
          turno: nuevo,
          clienteId: telefono,
          ocupados: refsPorPersona[libre].map((r) => r.id),
          cobro,
          token,
          estado: 'esperando',
          vence: Timestamp.fromMillis(hasta),
          creado: FieldValue.serverTimestamp()
        });
        if (esperas) anotarEsperas(tx, esperas, { ...sueltas, ...(porTransferencia ? { [turnoRef.id]: fichaDeEspera({ turno: nuevo, cobro, creado: ahora, vence: hasta }) } : {}) });
        return { turno: nuevo, vence: hasta };
      }

      if (esperas) anotarEsperas(tx, esperas, sueltas);
      nuevo.creado = FieldValue.serverTimestamp();
      refsPorPersona[libre].forEach((ref, k) => tx.set(ref, { personaId: persona.id, fecha: d.fecha, min: minutos[k], turnoId: turnoRef.id }));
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
      return { turno: nuevo };
    });

    if (!cobro) {
      if (!staff) await contarAlNegocio(negocio, 'nuevo', turnoRef.id, turno);
      return { turnoId: turnoRef.id, turno, token };
    }
    if (porTransferencia) {
      await contarAlNegocio(negocio, 'transferencia', turnoRef.id, { ...turno, monto: cobro.monto });
      const pago = { ...cobro, ...destinoDe(negocio), vence, pagina: linksDe(negocio, turnoRef.id, token, telefono).link };
      return { turnoId: turnoRef.id, turno: { ...turno, estado: 'esperando_pago' }, token, pago };
    }
    try {
      const preferencia = await cobros.cobrar(negocio, { turnoId: turnoRef.id, turno, cobro, token, vence });
      await base.collection('apartados').doc(turnoRef.id).update({ preferencia });
      return { turnoId: turnoRef.id, turno: { ...turno, estado: 'esperando_pago' }, token, pago: { ...cobro, link: preferencia.link, vence } };
    } catch (e) {
      await soltarApartado(negocio.id, turnoRef.id, 'fallido').catch(() => {});
      if (e.codigo) throw e;
      console.error('mercadopago', e);
      throw fallar('failed-precondition', 'No pudimos armar el pago con Mercado Pago. Probá de nuevo en un rato.');
    }
  }

  // Suelta un horario apartado que no se pagó. estado: 'vencido', 'cancelado' o 'fallido'.
  async function soltarApartado(negocioId, turnoId, estado = 'vencido') {
    const base = negocioRef(negocioId);
    const ref = base.collection('apartados').doc(turnoId);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const ap = snap.data();
      // Uno que esperaba una transferencia se puede descartar aunque ya haya vencido.
      const vencido = esTransferencia(ap?.cobro) && estado === 'cancelado' && ['vencido', 'sin-lugar'].includes(ap.estado);
      if (!snap.exists || (ap.estado !== 'esperando' && !vencido)) return false;
      const ocupados = await tx.getAll(...ap.ocupados.map((id) => base.collection('ocupados').doc(id)));
      // Si solo venció sigue en el panel: puede haber transferido sin avisar.
      const esperas = esTransferencia(ap.cobro) && estado !== 'vencido' ? await tx.get(esperasRef(base)) : null;
      ocupados.filter((o) => o.exists && o.data().turnoId === turnoId).forEach((o) => tx.delete(o.ref));
      tx.update(ref, { estado, soltado: FieldValue.serverTimestamp() });
      if (esperas) anotarEsperas(tx, esperas, { [turnoId]: null });
      return true;
    });
  }

  // Los apartados sin pagar que ya vencieron. Lo corre /api/avisos.
  async function vencerApartados(limite = 100) {
    const snap = await db.collectionGroup('apartados').where('estado', '==', 'esperando').where('vence', '<', Timestamp.now()).limit(limite).get();
    let soltados = 0;
    for (const d of snap.docs) if (await soltarApartado(d.ref.parent.parent.id, d.id, 'vencido').catch(() => false)) soltados += 1;
    return soltados;
  }

  // El cliente dice que ya transfirió. No confirma nada: el horario se le guarda hasta la hora del turno, para que no se venza
  // mientras el negocio mira su cuenta. Si ya había vencido, lo recupera si sigue libre. null si no hay nada que avisar.
  async function avisarTransferencia(negocio, turnoId) {
    const base = negocioRef(negocio.id);
    const ref = base.collection('apartados').doc(turnoId);
    const r = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const ap = snap.data();
      if (!snap.exists || !esTransferencia(ap.cobro) || !['esperando', 'vencido', 'sin-lugar'].includes(ap.estado)) return null;
      if (ap.avisado) return { ap };
      const ahora = Date.now();
      const inicio = ap.turno.inicio.toMillis();
      const esperas = await tx.get(esperasRef(base));
      const ocupados = await tx.getAll(...ap.ocupados.map((id) => base.collection('ocupados').doc(id)));
      const libre = ocupados.every((o) => libreEn(o, new Set([turnoId]), ahora));
      const { personaId, fecha, hora, duracion } = ap.turno;
      if (libre) ocupados.forEach((o, k) => tx.set(o.ref, { personaId, fecha, min: bloques(hora, duracion)[k], turnoId, vence: inicio }));
      const cambios = { estado: libre ? 'esperando' : 'sin-lugar', avisado: Timestamp.fromMillis(ahora), vence: Timestamp.fromMillis(inicio) };
      tx.update(ref, cambios);
      anotarEsperas(tx, esperas, { [turnoId]: { ...fichaDeEspera({ ...ap, ...cambios }), ...(libre ? {} : { sinLugar: true }) } });
      return { ap: { ...ap, ...cambios }, nuevo: true };
    });
    if (r?.nuevo) await contarAlNegocio(negocio, 'transferencia', turnoId, { ...r.ap.turno, monto: r.ap.cobro.monto, avisado: true });
    return r?.ap ?? null;
  }

  // Con el pago acreditado el apartado pasa a ser el turno. Devuelve 'sin-lugar' si en el medio alguien tomó el horario,
  // y 'devolver' si el cliente ya no lo quería o pagó dos veces: en los dos casos se le devuelve el pago.
  // pago: { id, monto, neto } de Mercado Pago (neto es lo que le llegó al negocio, si se sabe), o { medio: 'transferencia' } cuando el negocio vio la plata en su cuenta.
  // Se puede llamar más de una vez con el mismo pago.
  async function confirmarPago(negocio, turnoId, pago) {
    const base = negocioRef(negocio.id);
    const turnoRef = base.collection('turnos').doc(turnoId);
    const apartadoRef = base.collection('apartados').doc(turnoId);
    const aMano = pago.medio === 'transferencia';
    const recibo = aMano ? { medio: pago.medio } : { id: String(pago.id), monto: pago.monto };
    const r = await db.runTransaction(async (tx) => {
      const [hecho, snap] = await tx.getAll(turnoRef, apartadoRef);
      if (hecho.exists) return { resultado: aMano || hecho.data().adelanto?.idPago === recibo.id ? 'ya' : 'devolver', turno: hecho.data() };
      const ap = snap.data();
      if (!snap.exists || aMano !== esTransferencia(ap.cobro)) return { resultado: 'no-existe' };
      if (['cancelado', 'reemplazado'].includes(ap.estado)) {
        tx.update(apartadoRef, { pagoTarde: recibo });
        return { resultado: 'devolver', apartado: ap };
      }
      const ocupados = await tx.getAll(...ap.ocupados.map((id) => base.collection('ocupados').doc(id)));
      const esperas = aMano ? await tx.get(esperasRef(base)) : null;
      if (!ocupados.every((o) => libreEn(o, new Set([turnoId]), Date.now()))) {
        tx.update(apartadoRef, { estado: 'sin-lugar', pago: recibo });
        if (esperas) anotarEsperas(tx, esperas, { [turnoId]: { ...fichaDeEspera(ap), sinLugar: true } });
        return { resultado: 'sin-lugar', apartado: ap };
      }
      const t = ap.turno;
      const pagadoEn = Timestamp.now();
      // adelanto guarda cómo pagó (con Mercado Pago, para devolverlo); sena o pago es el cobro que ven la caja y los reportes.
      const medio = aMano ? 'transferencia' : 'mercadopago';
      const turno = {
        ...t,
        estado: 'confirmado',
        // La transferencia la confirma el negocio: ya lo vio.
        ...(aMano ? { visto: true } : {}),
        adelanto: { tipo: ap.cobro.tipo, monto: ap.cobro.monto, estado: 'pagado', medio, ...(aMano ? {} : { idPago: recibo.id }), pagadoEn },
        [campoDelAdelanto(ap.cobro)]: { medio, monto: ap.cobro.monto, cuando: pagadoEn, ...(aMano ? {} : { online: true }), ...(pago.neto ? { neto: pago.neto } : {}) },
        creado: FieldValue.serverTimestamp()
      };
      ocupados.forEach((o, k) => {
        const [personaId, fecha] = [t.personaId, t.fecha];
        tx.set(o.ref, { personaId, fecha, min: bloques(t.hora, t.duracion)[k], turnoId });
      });
      tx.create(turnoRef, turno);
      tx.set(
        base.collection('clientes').doc(t.clienteId),
        { nombre: t.cliente.nombre, telefono: t.clienteId, extra: t.cliente.extra ?? null, turnos: FieldValue.increment(1), ultimoTurno: t.fecha, actualizado: FieldValue.serverTimestamp() },
        { merge: true }
      );
      tx.update(apartadoRef, { estado: 'pagado', pago: recibo, pagadoEn: FieldValue.serverTimestamp() });
      if (esperas) anotarEsperas(tx, esperas, { [turnoId]: null });
      // El negocio puede confirmar la transferencia con el turno ya empezado: ahí avisarle que quedó confirmado no tiene sentido.
      if (t.inicio.toMillis() > Date.now()) encolarAvisos(tx, { negocio, turno, turnoId, tipoInicial: 'confirmacion' });
      return { resultado: 'confirmado', turno };
    });
    if (r.resultado === 'confirmado' && !aMano) await contarAlNegocio(negocio, 'nuevo', turnoId, r.turno);
    return r;
  }

  // Devuelve la seña por Mercado Pago y lo anota en el turno. Si falla, queda el error para el panel.
  async function devolverAdelanto(negocio, ref, adelanto) {
    try {
      const r = await cobros.devolver(negocio, adelanto);
      await ref.update({
        'adelanto.estado': 'devuelto',
        'adelanto.devueltoEn': FieldValue.serverTimestamp(),
        'adelanto.idDevolucion': r?.id != null ? String(r.id) : null,
        'adelanto.error': null,
        // La plata volvió al cliente: sale de la caja.
        [campoDelAdelanto(adelanto)]: null
      });
      return true;
    } catch (e) {
      console.error('devolver', e);
      await ref.update({ 'adelanto.estado': 'pagado', 'adelanto.error': `No se pudo devolver: ${String(e.message).slice(0, 160)}` });
      return false;
    }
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
        return tramo.every((s) => libreEn(s, new Set([ref.id]), Date.now()));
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

  // devolver: solo para el negocio, si devuelve o no la seña. El cliente que cancela a tiempo la recupera si el negocio lo eligió.
  async function cancelarTurno(negocio, ref, turno, { staff = false, motivo, avisar = true, devolver } = {}) {
    if (turno.estado !== 'confirmado') throw fallar('failed-precondition', 'Este turno ya estaba cancelado');
    controlarPlazoDeCambio(negocio, turno, staff);
    const base = negocioRef(negocio.id);
    // Una transferencia la devuelve el negocio a mano.
    const online = Boolean(cobros) && turno.adelanto?.estado === 'pagado' && turno.adelanto.medio !== 'transferencia';
    const devuelve = online && (staff ? devolver !== false : ajustesDeCobro(negocio).devolver !== false);
    const avisado = devuelve ? { ...turno, adelanto: { ...turno.adelanto, estado: 'devolviendo' } } : turno;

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
        visto: staff,
        ...(devuelve ? { 'adelanto.estado': 'devolviendo' } : {})
      });
      tx.set(base.collection('clientes').doc(turno.clienteId), { cancelados: FieldValue.increment(1) }, { merge: true });
      aplicarCancelacion();
      if (avisar) encolarAvisos(tx, { negocio, turno: avisado, turnoId: ref.id, tipoInicial: 'cancelacion' });
    });
    if (!staff) await contarAlNegocio(negocio, 'cancelacion', ref.id, { ...turno, motivo: String(motivo ?? '').slice(0, 200) });
    return { devuelto: devuelve ? await devolverAdelanto(negocio, ref, turno.adelanto) : null };
  }

  return {
    validarFechaHora,
    cargarAgenda,
    controlarVentana,
    controlarPlazoDeCambio,
    controlarTopeMensual,
    encolarAvisos,
    cancelarPendientes,
    crearTurno,
    cambiarTurno,
    cancelarTurno,
    soltarApartado,
    vencerApartados,
    avisarTransferencia,
    confirmarPago,
    devolverAdelanto
  };
}
