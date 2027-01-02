import { ahoraEn, aHora, fechaLarga, fechaRelativa } from './fechas.js';
import { MEDIOS_PAGO } from './negocio.js';
import { permite, precioTexto, serviciosEnPlan } from './planes.js';

const TIPOS = ['sena', 'pago'];
const enFecha = (cuando) => cuando?.toDate?.() ?? cuando ?? new Date();

export const empezo = (t, ahora) => t.fecha < ahora.fecha || (t.fecha === ahora.fecha && t.hora <= ahora.min);

export const pagado = (t) => (t.sena?.monto ?? 0) + (t.pago?.monto ?? 0);

export function falta(t) {
  if (t.pago || t.estado === 'cancelado' || t.estado === 'ausente') return 0;
  return Math.max(0, (t.precio ?? 0) - pagado(t));
}

// Un cobro cuenta el día en que entró. Si se anotó después del turno, cuenta el día del turno.
export function cobrosDe(t, zona) {
  return TIPOS.filter((tipo) => t[tipo]).map((tipo) => {
    const cuando = enFecha(t[tipo].cuando);
    const dia = ahoraEn(zona, cuando);
    const adelantado = dia.fecha < t.fecha;
    return {
      tipo,
      medio: t[tipo].medio,
      monto: t[tipo].monto ?? 0,
      // Lo que llegó a la cuenta: en un pago online, sin lo que descontó Mercado Pago.
      neto: t[tipo].neto ?? t[tipo].monto ?? 0,
      cuando,
      adelantado,
      fecha: adelantado ? dia.fecha : t.fecha,
      hora: adelantado ? dia.min : t.hora,
      turno: t
    };
  });
}

export function cobrosEntre(turnos, desde, hasta, zona) {
  return turnos.flatMap((t) => cobrosDe(t, zona)).filter((c) => c.fecha >= desde && c.fecha <= hasta);
}

// repone: vuelve a poner un cobro que se quitó recién, con su fecha original.
export function cambiosAlCobrar(t, { tipo, medio, monto }, { ahora, cuando, repone = false, fallar }) {
  if (!Object.hasOwn(MEDIOS_PAGO, String(medio))) throw fallar('invalid-argument', 'Elegí cómo pagó');
  if (typeof monto !== 'number' || !(monto >= 0 && monto <= 1000000000)) throw fallar('invalid-argument', 'Revisá el monto');
  if (t.estado === 'cancelado' && !repone) throw fallar('failed-precondition', 'Ese turno está cancelado');
  const campo = tipo === 'sena' && (repone || !t.precio || monto < t.precio) ? 'sena' : 'pago';
  if (t[campo]) throw fallar('already-exists', campo === 'sena' ? 'Ese turno ya tiene una seña' : 'Ese turno ya está cobrado');
  if (campo === 'sena' && !monto) throw fallar('invalid-argument', 'Escribí cuánto dejó de seña');
  const cambios = { [campo]: { medio, monto, cuando }, visto: true };
  if (campo === 'pago' && !repone && t.estado === 'confirmado' && empezo(t, ahora)) cambios.estado = 'completado';
  return cambios;
}

export function cambiosAlQuitar(tipo) {
  return Object.fromEntries((TIPOS.includes(tipo) ? [tipo] : TIPOS).map((campo) => [campo, null]));
}

// La seña o el pago completo al reservar. negocio.cobros lo escribe el servidor: el dueño lo cambia desde el panel.
export const MODOS_COBRO = ['no', 'sena', 'total'];
// Con Mercado Pago el pago se acredita y confirma solo. Por transferencia, el negocio mira su cuenta y confirma desde el panel.
export const VIAS_COBRO = ['mercadopago', 'transferencia'];
// Lo que tiene el cliente para pagar en Mercado Pago. El horario queda apartado unos minutos más, por si el pago tarda.
export const MINUTOS_PARA_PAGAR = 15;
export const MINUTOS_APARTADO = MINUTOS_PARA_PAGAR + 5;
// Minutos que se guarda el horario mientras hace la transferencia, para elegir en el panel.
export const ESPERAS = [60, 120, 360, 720, 1440];
export const SENA_BASE = { via: 'mercadopago', modo: 'no', tipo: 'porcentaje', valor: 30, devolver: true, alias: '', titular: '', espera: 120, recargo: false };

export const ajustesDeCobro = (negocio) => ({ ...SENA_BASE, ...(negocio?.cobros ?? {}) });

export const esTransferencia = (x) => x?.via === 'transferencia';

// Un alias (6 a 20 letras, números, puntos o guiones) o un CBU o CVU de 22 números. null si no es ninguno.
export function leerAlias(valor) {
  const limpio = String(valor ?? '').trim();
  const numeros = limpio.replace(/[\s-]/g, '');
  if (/^\d{22}$/.test(numeros)) return numeros;
  return /^[a-z0-9.-]{6,20}$/i.test(limpio) && /[a-z]/i.test(limpio) ? limpio : null;
}

export const nombreDelAlias = (alias) => (/^\d{22}$/.test(alias) ? 'CBU o CVU' : 'Alias');

// Lo que suben todos los precios, si el negocio lo elige, para compensar lo que descuenta Mercado Pago.
export const RECARGO = 10;

// Solo mientras cobra con Mercado Pago: por transferencia no hay nada que compensar.
export function conRecargo(negocio, servicio) {
  const c = ajustesDeCobro(negocio);
  if (!c.recargo || !c.conectado || esTransferencia(c) || !permite(negocio, 'cobros')) return servicio;
  const subir = (x) => (x.precio > 0 ? { ...x, precio: Math.round((x.precio * (100 + RECARGO)) / 100) } : x);
  return { ...subir(servicio), ...(servicio.opciones ? { opciones: servicio.opciones.map(subir) } : {}) };
}

// Lo que se puede reservar, con el precio que paga el cliente. El panel edita el precio sin recargo.
export const serviciosALaVenta = (negocio, servicios) => serviciosEnPlan(negocio, servicios).map((s) => conRecargo(negocio, s));

// Cuánto se paga al reservar ese servicio: { tipo: 'sena' | 'total', monto, total }, o null si no se pide nada.
// Si es por transferencia trae también via: 'transferencia'.
export function cobroDe(negocio, servicio) {
  const c = ajustesDeCobro(negocio);
  const puedeCobrar = esTransferencia(c) ? c.alias : c.conectado;
  if (!puedeCobrar || !['sena', 'total'].includes(c.modo) || !permite(negocio, 'cobros')) return null;
  const via = esTransferencia(c) ? { via: 'transferencia' } : {};
  const precio = Number(servicio?.precio) > 0 ? Math.round(Number(servicio.precio)) : 0;
  if (c.modo === 'total') return precio ? { tipo: 'total', monto: precio, total: precio, ...via } : null;
  const monto = c.tipo === 'monto' ? Math.round(Number(c.valor)) : Math.round((precio * Number(c.valor)) / 100);
  if (!(monto > 0)) return null;
  return { tipo: 'sena', monto: precio ? Math.min(monto, precio) : monto, total: precio || null, ...via };
}

// A dónde se transfiere. Sale siempre de lo que el negocio tiene guardado ahora, por si corrige el alias.
export function destinoDe(negocio) {
  const { alias, titular } = ajustesDeCobro(negocio);
  return { alias, titular };
}

// Hasta cuándo se guarda el horario: "hoy a las 14:30".
export function hastaCuando(vence, zona, ahora = Date.now()) {
  const limite = ahoraEn(zona, new Date(vence));
  return `${fechaRelativa(limite.fecha, ahoraEn(zona, new Date(ahora)).fecha).replace(/^(?!hoy|mañana)/, 'el ')} a las ${aHora(limite.min)}`;
}

const UN_DIA = 86400000;

// Lo que espera una transferencia, para el panel: primero lo que el cliente avisó que pagó. Lo que venció sin aviso queda
// dos días, porque puede haber transferido igual; lo demás se va un día después del turno.
export function transferenciasVigentes(lista, ahora = Date.now()) {
  return Object.entries(lista ?? {})
    .map(([id, t]) => ({ id, ...t }))
    .filter((t) => t.inicio > ahora - UN_DIA && (t.avisado || t.vence > ahora - 2 * UN_DIA))
    .sort((a, b) => Boolean(b.avisado) - Boolean(a.avisado) || Number(b.vence > ahora) - Number(a.vence > ahora) || a.creado - b.creado);
}

export const COBRO_ONLINE = 'Ese cobro entró por Mercado Pago. Para devolverlo, cancelá el turno y elegí devolverlo.';

export const nombreDelCobro = (tipo) => (tipo === 'total' ? 'pago' : 'seña');

// El pago online queda en el mismo campo que un cobro de caja: la seña en sena, el turno completo en pago.
export const campoDelAdelanto = (adelanto) => (adelanto?.tipo === 'total' ? 'pago' : 'sena');

// Lo que se le contesta al cliente cuando el horario queda apartado hasta que pague.
export function textoDelPago(pago, { fecha, hora, zona, ahora }) {
  if (esTransferencia(pago)) {
    return [
      `Te guardo el ${fechaLarga(fecha)} a las ${aHora(hora)} hasta ${hastaCuando(pago.vence, zona, ahora)}. Para confirmarlo, transferí ${pago.tipo === 'total' ? `el total de ${precioTexto(pago.monto)}` : `la seña de ${precioTexto(pago.monto)}`}.`,
      `${nombreDelAlias(pago.alias)}: *${pago.alias}*${pago.titular ? `\nA nombre de ${pago.titular}` : ''}`,
      pago.pagina ? `Desde acá copiás los datos con un toque y avisás cuando transferiste:\n${pago.pagina}` : 'Cuando transfieras, mandá el comprobante por acá.',
      'El turno queda confirmado cuando el negocio ve la transferencia, y ahí te llega la confirmación.'
    ].join('\n\n');
  }
  const que = pago.tipo === 'total' ? `pagá el turno (${precioTexto(pago.monto)})` : `pagá la seña de ${precioTexto(pago.monto)}`;
  return `Te guardo el ${fechaLarga(fecha)} a las ${aHora(hora)} por ${MINUTOS_PARA_PAGAR} minutos. Para confirmarlo, ${que} con Mercado Pago:\n${pago.link}\n\nCuando se acredite te llega la confirmación por acá.`;
}
