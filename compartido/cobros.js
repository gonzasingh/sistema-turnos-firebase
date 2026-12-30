import { ahoraEn, aHora, fechaLarga } from './fechas.js';
import { MEDIOS_PAGO } from './negocio.js';
import { permite, precioTexto } from './planes.js';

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

// La seña o el pago completo con Mercado Pago al reservar. negocio.cobros lo escribe el servidor: el dueño lo cambia desde el panel.
export const MODOS_COBRO = ['no', 'sena', 'total'];
// Lo que tiene el cliente para pagar en Mercado Pago. El horario queda apartado unos minutos más, por si el pago tarda.
export const MINUTOS_PARA_PAGAR = 15;
export const MINUTOS_APARTADO = MINUTOS_PARA_PAGAR + 5;
export const SENA_BASE = { modo: 'no', tipo: 'porcentaje', valor: 30, devolver: true };

export const ajustesDeCobro = (negocio) => ({ ...SENA_BASE, ...(negocio?.cobros ?? {}) });

// Cuánto se paga al reservar ese servicio: { tipo: 'sena' | 'total', monto, total }, o null si no se pide nada.
export function cobroDe(negocio, servicio) {
  const c = ajustesDeCobro(negocio);
  if (!c.conectado || !['sena', 'total'].includes(c.modo) || !permite(negocio, 'cobros')) return null;
  const precio = Number(servicio?.precio) > 0 ? Math.round(Number(servicio.precio)) : 0;
  if (c.modo === 'total') return precio ? { tipo: 'total', monto: precio, total: precio } : null;
  const monto = c.tipo === 'monto' ? Math.round(Number(c.valor)) : Math.round((precio * Number(c.valor)) / 100);
  if (!(monto > 0)) return null;
  return { tipo: 'sena', monto: precio ? Math.min(monto, precio) : monto, total: precio || null };
}

export const COBRO_ONLINE = 'Ese cobro entró por Mercado Pago. Para devolverlo, cancelá el turno y elegí devolverlo.';

export const nombreDelCobro = (tipo) => (tipo === 'total' ? 'pago' : 'seña');

// El pago online queda en el mismo campo que un cobro de caja: la seña en sena, el turno completo en pago.
export const campoDelAdelanto = (adelanto) => (adelanto?.tipo === 'total' ? 'pago' : 'sena');

// Lo que se le contesta al cliente cuando el horario queda apartado hasta que pague.
export function textoDelPago(pago, { fecha, hora }) {
  const que = pago.tipo === 'total' ? `pagá el turno (${precioTexto(pago.monto)})` : `pagá la seña de ${precioTexto(pago.monto)}`;
  return `Te guardo el ${fechaLarga(fecha)} a las ${aHora(hora)} por ${MINUTOS_PARA_PAGAR} minutos. Para confirmarlo, ${que} con Mercado Pago:\n${pago.link}\n\nCuando se acredite te llega la confirmación por acá.`;
}
