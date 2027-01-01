import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cobrosEntre } from '../compartido/cobros.js';
import { instante } from '../compartido/fechas.js';
import { caja, diasSinVenir, ingresosEsperados, ocupacion, reporte } from '../compartido/reportes.js';
import { armarMensaje, enviaAviso, respuestaAutomatica, saleAviso } from '../compartido/mensajes.js';

const lunes = '2026-12-14';
const zona = 'America/Argentina/Buenos_Aires';
const cobro = (monto, medio = 'efectivo', fecha = lunes, min = 700) => ({ monto, medio, cuando: instante(fecha, min, zona) });
const horario = { lun: [{ desde: '09:00', hasta: '13:00' }], mar: [], mie: [], jue: [], vie: [], sab: [], dom: [] };
const equipo = [{ id: 'a', horario }, { id: 'b', horario, activo: false }];
const turno = (extra) => ({ fecha: lunes, hora: 600, duracion: 60, precio: 1000, estado: 'completado', personaId: 'a', personaNombre: 'Ana', servicioId: 's', servicioNombre: 'Corte', ...extra });

test('la caja suma cobros y movimientos', () => {
  const turnos = [
    turno({ pago: cobro(900) }),
    turno({ pago: cobro(1100, 'tarjeta'), personaId: 'b', personaNombre: 'Beto' }),
    turno({}),
    turno({ estado: 'cancelado' })
  ];
  const movimientos = [
    { tipo: 'gasto', monto: 300, medio: 'efectivo' },
    { tipo: 'ingreso', monto: 500, medio: 'efectivo' }
  ];
  const c = caja({ turnos, cobros: cobrosEntre(turnos, lunes, lunes, zona), movimientos, comisiones: { a: 50 } });
  assert.equal(c.ingresos, 2500);
  assert.equal(c.egresos, 300);
  assert.equal(c.saldo, 2200);
  assert.deepEqual(c.medios.map((m) => [m.id, m.ingresos, m.egresos]), [['efectivo', 1400, 300], ['tarjeta', 1100, 0]]);
  assert.equal(c.personas.find((p) => p.id === 'a').comision, 450);
  assert.equal(c.personas.find((p) => p.id === 'b').comision, 0);
});

test('una seña y un pago adelantado entran el día que se cobran', () => {
  const despues = '2026-12-22';
  const conSena = turno({ fecha: despues, estado: 'confirmado', precio: 5000, sena: cobro(2000) });
  const pagoYa = turno({ fecha: despues, estado: 'confirmado', precio: 3000, pago: cobro(3000, 'transferencia'), personaId: 'b', personaNombre: 'Beto' });
  const turnos = [conSena, pagoYa];
  const hoy = cobrosEntre(turnos, lunes, lunes, zona);
  assert.deepEqual(hoy.map((c) => [c.tipo, c.monto, c.adelantado]), [['sena', 2000, true], ['pago', 3000, true]]);
  const c = caja({ turnos: [], cobros: hoy, movimientos: [], comisiones: { b: 50 } });
  assert.equal(c.ingresos, 5000);
  assert.deepEqual(c.personas, []);

  assert.equal(ingresosEsperados(turnos, lunes, '2026-12-20', zona), 5000);
  assert.equal(ingresosEsperados(turnos, '2026-12-21', '2026-12-27', zona), 3000);

  const r = reporte(turnos, { equipo, bloqueos: [], desde: lunes, hasta: '2026-12-20', zona });
  assert.equal(r.ingresos, 5000);
  assert.equal(r.turnos, 0);
  assert.equal(r.dias[0].ingresos, 5000);
});

test('el turno señado termina de cobrarse sin contar la seña dos veces', () => {
  const t = turno({ precio: 5000, sena: cobro(2000, 'efectivo', '2026-12-10'), pago: cobro(3000, 'tarjeta', '2026-12-15') });
  assert.deepEqual(cobrosEntre([t], '2026-12-07', '2026-12-13', zona).map((c) => c.monto), [2000]);
  const delDia = cobrosEntre([t], lunes, lunes, zona);
  assert.deepEqual(delDia.map((c) => c.monto), [3000]);
  assert.equal(caja({ turnos: [t], cobros: delDia, movimientos: [], comisiones: { a: 10 } }).personas[0].comision, 500);
});

test('el reporte no cuenta cancelados y mide la ocupación del equipo activo', () => {
  const turnos = [turno({}), turno({ hora: 660, estado: 'ausente' }), turno({ hora: 720, estado: 'cancelado' }), turno({ fecha: '2026-12-01' })];
  const r = reporte(turnos, { equipo, bloqueos: [], desde: lunes, hasta: lunes, zona });
  assert.equal(r.turnos, 2);
  assert.equal(r.ingresos, 1000);
  assert.equal(r.cancelados, 1);
  assert.equal(r.ausentes, 1);
  assert.equal(r.ocupacion, 0.5);
  assert.equal(ocupacion([], equipo, [{ desde: lunes, hasta: lunes }], lunes, lunes), 0);
  assert.equal(diasSinVenir({ ultimoTurno: lunes }, '2026-12-20'), 6);
});

test('el reporte separa las opciones de un mismo servicio', () => {
  const zona1 = { servicioNombre: 'Depilación: Axilas (mujeres)', opcionId: 'axilas' };
  const turnos = [turno(zona1), turno({ ...zona1, hora: 660 }), turno({ hora: 720, servicioNombre: 'Depilación: Espalda (hombres)', opcionId: 'espalda' }), turno({ hora: 780 })];
  const r = reporte(turnos, { equipo, bloqueos: [], desde: lunes, hasta: lunes, zona });
  assert.deepEqual(r.servicios.map((s) => [s.id, s.nombre, s.turnos]), [
    ['s/axilas', 'Depilación: Axilas (mujeres)', 2],
    ['s/espalda', 'Depilación: Espalda (hombres)', 1],
    ['s', 'Corte', 1]
  ]);
});

test('un turno con varias opciones cuenta en cada una y reparte lo que entró', () => {
  const opciones = [{ id: 'axilas', nombre: 'Depilación: Axilas', precio: 1000 }, { id: 'pierna', nombre: 'Depilación: Pierna', precio: 3000 }];
  const turnos = [turno({ servicioNombre: 'Depilación: Axilas, Pierna', opciones, precio: 4000, pago: cobro(2000) }), turno({ hora: 720, servicioNombre: 'Depilación: Axilas', opciones: opciones.slice(0, 1) })];
  const r = reporte(turnos, { equipo, bloqueos: [], desde: lunes, hasta: lunes, zona });
  assert.equal(r.turnos, 2);
  assert.deepEqual(r.servicios.map((s) => [s.id, s.nombre, s.turnos, s.ingresos]), [
    ['s/axilas', 'Depilación: Axilas', 2, 1500],
    ['s/pierna', 'Depilación: Pierna', 1, 1500]
  ]);
});

test('los avisos se apagan por tipo o todos juntos, y aceptan texto propio', () => {
  assert.equal(enviaAviso({}, 'confirmacion'), true);
  assert.equal(enviaAviso({ avisos: { confirmacion: false } }, 'confirmacion'), false);
  assert.equal(enviaAviso({ avisos: { activos: false } }, 'recordatorio24'), false);

  assert.equal(saleAviso({ whatsapp: { via: 'web' } }, 'confirmacion'), true);
  assert.equal(saleAviso({ whatsapp: { via: 'web', conectado: false } }, 'confirmacion'), false);
  assert.equal(saleAviso({ whatsapp: { via: 'meta', conectado: false } }, 'confirmacion'), true);
  assert.equal(saleAviso({}, 'confirmacion'), false);

  const negocio = { nombre: 'Estudio', direccion: 'Calle 1', avisos: { textos: { confirmacion: '{nombre}: {servicio} a las {hora} en {negocio}. {otra} {link}', respuesta: 'Buenas {nombre}, esto es {negocio}.' } } };
  const datos = { cliente: { nombre: 'Juan Pérez' }, fecha: lunes, hora: 600, servicioNombre: 'Corte', personaNombre: 'Ana' };
  assert.equal(armarMensaje('confirmacion', { negocio, turno: datos, link: 'https://x', hoy: lunes }).texto, 'Juan: Corte a las 10:00 en Estudio. {otra} https://x');
  assert.match(armarMensaje('recordatorio24', { negocio, turno: datos, link: 'https://x', hoy: lunes }).texto, /te esperamos mañana/);
  assert.match(respuestaAutomatica({ negocio, nombre: 'Juan', linkReservas: 'https://x' }), /^Buenas Juan, esto es Estudio\./);
  assert.match(respuestaAutomatica({ negocio, nombre: '', linkReservas: 'https://x' }), /^Buenas, esto es Estudio\./);
});
