// La seña o el pago completo con Mercado Pago. negocio.cobros lo escribe el servidor: el dueño lo cambia desde el panel.
import { aHora, fechaLarga } from './fechas.js';
import { permite, precioTexto } from './planes.js';

export const MODOS_COBRO = ['no', 'sena', 'total'];
// Lo que tiene el cliente para pagar en Mercado Pago. El horario queda apartado unos minutos más, por si el pago tarda.
export const MINUTOS_PARA_PAGAR = 15;
export const MINUTOS_APARTADO = MINUTOS_PARA_PAGAR + 5;
export const SENA_BASE = { modo: 'no', tipo: 'porcentaje', valor: 30, devolver: true };

export const cobrosDe = (negocio) => ({ ...SENA_BASE, ...(negocio?.cobros ?? {}) });

// Cuánto se paga al reservar ese servicio: { tipo: 'sena' | 'total', monto, total }, o null si no se pide nada.
export function cobroDe(negocio, servicio) {
  const c = cobrosDe(negocio);
  if (!c.conectado || !['sena', 'total'].includes(c.modo) || !permite(negocio, 'cobros')) return null;
  const precio = Number(servicio?.precio) > 0 ? Math.round(Number(servicio.precio)) : 0;
  if (c.modo === 'total') return precio ? { tipo: 'total', monto: precio, total: precio } : null;
  const monto = c.tipo === 'monto' ? Math.round(Number(c.valor)) : Math.round((precio * Number(c.valor)) / 100);
  if (!(monto > 0)) return null;
  return { tipo: 'sena', monto: precio ? Math.min(monto, precio) : monto, total: precio || null };
}

export const pagadoDe = (t) => (t?.adelanto?.estado === 'pagado' ? t.adelanto.monto ?? 0 : 0);

// Lo que falta cobrar en el local, descontada la seña.
export const faltaCobrar = (t) => Math.max(0, (t?.precio ?? 0) - pagadoDe(t));

export const pagoCompleto = (t) => pagadoDe(t) > 0 && faltaCobrar(t) === 0;

export const nombreDelCobro = (tipo) => (tipo === 'total' ? 'pago' : 'seña');

// Lo que se le contesta al cliente cuando el horario queda apartado hasta que pague.
export function textoDelPago(pago, { fecha, hora }) {
  const que = pago.tipo === 'total' ? `pagá el turno (${precioTexto(pago.monto)})` : `pagá la seña de ${precioTexto(pago.monto)}`;
  return `Te guardo el ${fechaLarga(fecha)} a las ${aHora(hora)} por ${MINUTOS_PARA_PAGAR} minutos. Para confirmarlo, ${que} con Mercado Pago:\n${pago.link}\n\nCuando se acredite te llega la confirmación por acá.`;
}
