import { ahoraEn } from './fechas.js';
import { MEDIOS_PAGO } from './negocio.js';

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
