// Las operaciones que llaman la web y el panel. Las sirven Vercel (api/) o las Cloud Functions.
import { timingSafeEqual } from 'node:crypto';
import { COBRO_ONLINE, cambiosAlCobrar, cambiosAlQuitar, campoDelAdelanto, destinoDe, esTransferencia } from './cobros.js';
import { ahoraEn } from './fechas.js';
import { crearLimpieza } from './limpieza.js';
import { enviaAviso } from './mensajes.js';
import { enMs, permite, precioTexto } from './planes.js';
import { crearReservas } from './reservas.js';

// Cómo se ve, desde el link, un turno que todavía espera el pago.
function estadoDelApartado(ap, ahora = Date.now()) {
  if (ap.estado === 'esperando') return enMs(ap.vence) > ahora ? 'esperando_pago' : 'vencido';
  if (ap.estado === 'sin-lugar') return 'sin_lugar';
  if (ap.estado === 'cancelado') return 'cancelado';
  return ap.estado === 'pagado' ? 'confirmado' : 'vencido';
}

// enviarAhora(ref, negocio) es para quien puede mandar por la API de Meta; sin eso el mensaje queda en la cola.
// cobros (solo la API): cobrar, devolver y acreditar(negocio, pagoId) con Mercado Pago.
export function crearOperaciones({ db, FieldValue, Timestamp, fallar, linksDe, enviarAhora, notificar, cobros = null }) {
  const reservas = crearReservas({ db, FieldValue, Timestamp, fallar, linksDe, notificar, cobros });
  const borrar = crearLimpieza({ db, Timestamp, fallar });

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
      extra: t.cliente.extra ?? null,
      adelanto: t.adelanto ? { tipo: t.adelanto.tipo, monto: t.adelanto.monto, estado: t.adelanto.estado } : null
    };
  }

  async function leerApartado(d, auth, negocio) {
    const ref = db.doc(`negocios/${negocio.id}/apartados/${identificador(d.turnoId, 60, 'el turno')}`);
    const snap = await ref.get();
    if (!snap.exists) throw fallar('not-found', 'No encontramos ese turno');
    const staff = await esEquipo(auth, negocio.id);
    if (!staff && !tokenValido(snap.data().token, d.token)) throw fallar('permission-denied', 'El link no es válido');
    return { ref, ap: snap.data(), staff };
  }

  function publicoDelApartado(negocio, id, ap) {
    return {
      ...datosPublicos(negocio, id, ap.turno),
      estado: estadoDelApartado(ap),
      modificable: false,
      pago: {
        tipo: ap.cobro.tipo,
        monto: ap.cobro.monto,
        total: ap.cobro.total ?? null,
        link: ap.preferencia?.link ?? null,
        vence: enMs(ap.vence),
        ...(esTransferencia(ap.cobro) ? { via: 'transferencia', ...destinoDe(negocio), avisado: Boolean(ap.avisado) } : {})
      }
    };
  }

  async function reservar(d, auth) {
    const negocio = await leerNegocio(d.negocioId);
    const staff = await esEquipo(auth, negocio.id);
    const { turnoId, turno, token, pago } = await reservas.crearTurno(negocio, d, { staff });
    return { ...datosPublicos(negocio, turnoId, turno), token, link: linksDe(negocio, turnoId, token).link, ...(pago ? { pago } : {}) };
  }

  async function verTurno(d, auth) {
    const negocio = await leerNegocio(d.negocioId);
    const existe = (await db.doc(`negocios/${negocio.id}/turnos/${identificador(d.turnoId, 60, 'el turno')}`).get()).exists;
    if (!existe) {
      let { ref, ap } = await leerApartado(d, auth, negocio);
      // Vuelve de Mercado Pago con el número de pago: si el aviso todavía no llegó, se mira acá.
      if (ap.estado === 'esperando' && d.pagoId && cobros?.acreditar) {
        await cobros.acreditar(negocio, String(d.pagoId).slice(0, 40)).catch((e) => console.error('acreditar', e));
        ap = (await ref.get()).data();
      }
      if (ap.estado !== 'pagado') return publicoDelApartado(negocio, d.turnoId, ap);
    }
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
    if (!(await db.doc(`negocios/${negocio.id}/turnos/${identificador(d.turnoId, 60, 'el turno')}`).get()).exists) {
      const { ap, staff } = await leerApartado(d, auth, negocio);
      if (ap.avisado && !staff) throw fallar('failed-precondition', 'Ya avisaste que transferiste. Para cancelarlo, escribile al negocio.');
      await reservas.soltarApartado(negocio.id, d.turnoId, 'cancelado');
      return { ok: true };
    }
    const { ref, turno, staff } = await autorizar(d, auth, negocio);
    const { devuelto } = await reservas.cancelarTurno(negocio, ref, turno, { staff, motivo: d.motivo, avisar: d.avisar !== false, devolver: staff ? d.devolver : undefined });
    return { ok: true, devuelto };
  }

  // El cliente toca "Ya transferí" en la página de su turno.
  async function avisarTransferencia(d, auth) {
    const negocio = await leerNegocio(d.negocioId);
    const { ap } = await leerApartado(d, auth, negocio);
    if (!(await reservas.avisarTransferencia(negocio, d.turnoId)) && ap.estado !== 'pagado') {
      throw fallar('failed-precondition', 'Esa reserva ya no está guardada. Escribile al negocio por WhatsApp.');
    }
    return verTurno(d, auth);
  }

  // El negocio vio la transferencia en su cuenta: recién ahora se crea el turno y sale la confirmación.
  async function confirmarTransferencia(d, auth) {
    const negocio = await leerNegocio(d.negocioId);
    if (!(await esEquipo(auth, negocio.id))) throw fallar('permission-denied', 'No tenés acceso a este negocio');
    const turnoId = identificador(d.turnoId, 60, 'el turno');
    const { resultado, turno } = await reservas.confirmarPago(negocio, turnoId, { medio: 'transferencia' });
    if (resultado === 'sin-lugar') throw fallar('failed-precondition', 'Ese horario ya es de otra persona. Arreglá otro con el cliente y cargalo desde la agenda.');
    if (!turno) throw fallar('not-found', 'Esa reserva ya no está: el cliente la canceló o eligió otro horario.');
    return datosPublicos(negocio, turnoId, turno);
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

  // Borra del panel mensajes enviados, charlas o turnos cancelados: los de ids, o un grupo entero con cuales.
  async function borrarRegistros(d, auth) {
    const negocioId = identificador(d.negocioId, 80, 'el negocio');
    if (!(await esEquipo(auth, negocioId))) throw fallar('permission-denied', 'No tenés acceso a este negocio');
    if (d.ids != null && !Array.isArray(d.ids)) throw fallar('invalid-argument', 'Elegí qué borrar');
    return borrar({ negocioId, de: d.de, cuales: d.cuales, ids: d.ids?.map((id) => identificador(id, 60, 'la selección')) });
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

  // Lo que de verdad llegó de un pago online, si Mercado Pago descontó algo más de lo que informa.
  async function corregirNeto(d, auth) {
    const { conTurno } = await turnoDelEquipo(d, auth);
    await conTurno((turno) => {
      const campo = d.tipo === 'pago' ? 'pago' : 'sena';
      if (!turno[campo]?.online) throw fallar('failed-precondition', 'Ese cobro no entró por Mercado Pago');
      if (typeof d.neto !== 'number' || !(d.neto > 0 && d.neto <= turno[campo].monto)) throw fallar('invalid-argument', `Escribí un monto entre $1 y ${precioTexto(turno[campo].monto)}`);
      return { [`${campo}.neto`]: Math.round(d.neto) };
    });
    return { ok: true };
  }

  async function quitarCobro(d, auth) {
    const { conTurno } = await turnoDelEquipo(d, auth);
    await conTurno((turno) => {
      if ((d.tipo ? [d.tipo] : ['sena', 'pago']).some((campo) => turno[campo]?.online)) throw fallar('failed-precondition', COBRO_ONLINE);
      // La seña por transferencia se quita a mano: deja de figurar como pagada.
      const suya = turno.adelanto?.medio === 'transferencia' && (!d.tipo || d.tipo === campoDelAdelanto(turno.adelanto));
      return { ...cambiosAlQuitar(d.tipo), ...(suya ? { adelanto: null } : {}) };
    });
    return { ok: true };
  }

  return { reservar, verTurno, cambiarTurno, cancelarTurno, avisarTransferencia, confirmarTransferencia, reintentarMensaje, borrarRegistros, cobrarTurno, corregirNeto, quitarCobro };
}
