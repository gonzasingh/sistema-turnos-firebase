import { estaBloqueado, rangosDelDia } from './agenda.js';
import { aMin, diasEntre, sumarDias } from './fechas.js';
import { faltaCobrar, pagadoDe } from './cobros.js';
import { MEDIOS_PAGO } from './negocio.js';

const sumar = (lista, valor) => lista.reduce((total, x) => total + valor(x), 0);

// Lo que entró: la seña pagada por Mercado Pago más lo cobrado en el local, o el precio si se atendió y nadie cargó el cobro.
export function ingresoDe(t) {
  const sena = pagadoDe(t);
  if (t.pago) return sena + (t.pago.monto ?? 0);
  return t.estado === 'completado' ? Math.max(t.precio ?? 0, sena) : sena;
}

// Lo que se espera de un turno que todavía sigue en pie.
export function esperadoDe(t) {
  return t.estado === 'confirmado' && !t.pago ? Math.max(t.precio ?? 0, pagadoDe(t)) : ingresoDe(t);
}

export function minutosAbiertos(equipo, bloqueos, desde, hasta) {
  let total = 0;
  const activos = equipo.filter((p) => p.activo !== false);
  for (let i = 0; i <= diasEntre(desde, hasta); i++) {
    const fecha = sumarDias(desde, i);
    for (const p of activos) {
      for (const r of rangosDelDia(p, fecha)) {
        for (let m = aMin(r.desde); m < aMin(r.hasta); m += 15) if (!estaBloqueado(bloqueos, p.id, fecha, m, m + 15)) total += 15;
      }
    }
  }
  return total;
}

export function ocupacion(turnos, equipo, bloqueos, desde, hasta) {
  const abiertos = minutosAbiertos(equipo, bloqueos, desde, hasta);
  const tomados = sumar(turnos.filter((t) => t.estado !== 'cancelado' && t.fecha >= desde && t.fecha <= hasta), (t) => t.duracion);
  return abiertos ? Math.min(1, tomados / abiertos) : 0;
}

function ranking(turnos, clave, nombre) {
  const grupos = new Map();
  for (const t of turnos) {
    const g = grupos.get(t[clave]) ?? { id: t[clave], nombre: t[nombre], turnos: 0, ingresos: 0 };
    g.turnos += 1;
    g.ingresos += ingresoDe(t);
    grupos.set(t[clave], g);
  }
  return [...grupos.values()].sort((a, b) => b.turnos - a.turnos || b.ingresos - a.ingresos);
}

export function reporte(turnos, { equipo, bloqueos, desde, hasta }) {
  const del = turnos.filter((t) => t.fecha >= desde && t.fecha <= hasta);
  const vigentes = del.filter((t) => t.estado !== 'cancelado');
  const dias = Array.from({ length: diasEntre(desde, hasta) + 1 }, (_, i) => {
    const fecha = sumarDias(desde, i);
    const suyos = vigentes.filter((t) => t.fecha === fecha);
    return { fecha, turnos: suyos.length, ingresos: sumar(suyos, ingresoDe) };
  });
  const horas = new Map();
  vigentes.forEach((t) => horas.set(Math.floor(t.hora / 60), (horas.get(Math.floor(t.hora / 60)) ?? 0) + 1));
  const terminados = vigentes.filter((t) => t.estado !== 'confirmado');
  return {
    dias,
    turnos: vigentes.length,
    ingresos: sumar(vigentes, ingresoDe),
    ocupacion: ocupacion(del, equipo, bloqueos, desde, hasta),
    cancelados: del.length - vigentes.length,
    ausentes: terminados.filter((t) => t.estado === 'ausente').length,
    terminados: terminados.length,
    servicios: ranking(vigentes, 'servicioId', 'servicioNombre'),
    personas: ranking(vigentes, 'personaId', 'personaNombre'),
    horas: [...horas].sort((a, b) => a[0] - b[0]).map(([hora, cantidad]) => ({ hora, cantidad }))
  };
}

export function caja(turnos, movimientos, comisiones = {}) {
  const cobrados = turnos.filter((t) => t.pago);
  const senados = turnos.filter((t) => pagadoDe(t) > 0);
  const porCobrar = turnos.filter((t) => t.estado === 'completado' && !t.pago && faltaCobrar(t) > 0);
  const gastos = movimientos.filter((m) => m.tipo === 'gasto');
  const otros = movimientos.filter((m) => m.tipo === 'ingreso');
  const entradas = [
    ...cobrados.map((t) => ({ medio: t.pago.medio, monto: t.pago.monto, personaId: t.personaId, personaNombre: t.personaNombre })),
    ...senados.map((t) => ({ medio: 'mercadopago', monto: pagadoDe(t), personaId: t.personaId, personaNombre: t.personaNombre })),
    ...otros
  ];
  const personas = new Map();
  for (const e of entradas.filter((x) => x.personaId)) {
    const p = personas.get(e.personaId) ?? { id: e.personaId, nombre: e.personaNombre, cobrado: 0 };
    p.cobrado += e.monto;
    personas.set(e.personaId, p);
  }
  const ingresos = sumar(entradas, (e) => e.monto);
  const egresos = sumar(gastos, (g) => g.monto);
  return {
    ingresos,
    egresos,
    saldo: ingresos - egresos,
    porCobrar: { cantidad: porCobrar.length, monto: sumar(porCobrar, faltaCobrar), turnos: porCobrar },
    senas: { cantidad: senados.length, monto: sumar(senados, pagadoDe) },
    medios: Object.entries(MEDIOS_PAGO)
      .map(([id, nombre]) => ({
        id,
        nombre,
        ingresos: sumar(entradas.filter((e) => e.medio === id), (e) => e.monto),
        egresos: sumar(gastos.filter((g) => g.medio === id), (g) => g.monto)
      }))
      .filter((m) => m.ingresos || m.egresos),
    personas: [...personas.values()]
      .map((p) => ({ ...p, porcentaje: comisiones[p.id] ?? 0, comision: Math.round((p.cobrado * (comisiones[p.id] ?? 0)) / 100) }))
      .sort((a, b) => b.cobrado - a.cobrado)
  };
}

// Días desde la última visita. Negativo si ya tiene un turno por delante.
export function diasSinVenir(cliente, hoy) {
  return cliente.ultimoTurno ? diasEntre(cliente.ultimoTurno, hoy) : null;
}
