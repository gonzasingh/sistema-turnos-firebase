import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caja, diasSinVenir, ocupacion, reporte } from '../compartido/reportes.js';
import { armarMensaje, enviaAviso, respuestaAutomatica, saleAviso } from '../compartido/mensajes.js';

const lunes = '2026-12-14';
const horario = { lun: [{ desde: '09:00', hasta: '13:00' }], mar: [], mie: [], jue: [], vie: [], sab: [], dom: [] };
const equipo = [{ id: 'a', horario }, { id: 'b', horario, activo: false }];
const turno = (extra) => ({ fecha: lunes, hora: 600, duracion: 60, precio: 1000, estado: 'completado', personaId: 'a', personaNombre: 'Ana', servicioId: 's', servicioNombre: 'Corte', ...extra });

test('la caja suma cobros y movimientos, y separa lo que falta cobrar', () => {
  const turnos = [
    turno({ pago: { medio: 'efectivo', monto: 900 } }),
    turno({ pago: { medio: 'tarjeta', monto: 1100 }, personaId: 'b', personaNombre: 'Beto' }),
    turno({}),
    turno({ estado: 'cancelado' })
  ];
  const movimientos = [
    { tipo: 'gasto', monto: 300, medio: 'efectivo' },
    { tipo: 'ingreso', monto: 500, medio: 'efectivo' }
  ];
  const c = caja(turnos, movimientos, { a: 50 });
  assert.equal(c.ingresos, 2500);
  assert.equal(c.egresos, 300);
  assert.equal(c.saldo, 2200);
  assert.equal(c.porCobrar.cantidad, 1);
  assert.equal(c.porCobrar.monto, 1000);
  assert.deepEqual(c.medios.map((m) => [m.id, m.ingresos, m.egresos]), [['efectivo', 1400, 300], ['tarjeta', 1100, 0]]);
  assert.equal(c.personas.find((p) => p.id === 'a').comision, 450);
  assert.equal(c.personas.find((p) => p.id === 'b').comision, 0);
});

test('el reporte no cuenta cancelados y mide la ocupación del equipo activo', () => {
  const turnos = [turno({}), turno({ hora: 660, estado: 'ausente' }), turno({ hora: 720, estado: 'cancelado' }), turno({ fecha: '2026-12-01' })];
  const r = reporte(turnos, { equipo, bloqueos: [], desde: lunes, hasta: lunes });
  assert.equal(r.turnos, 2);
  assert.equal(r.ingresos, 1000);
  assert.equal(r.cancelados, 1);
  assert.equal(r.ausentes, 1);
  assert.equal(r.ocupacion, 0.5);
  assert.equal(ocupacion([], equipo, [{ desde: lunes, hasta: lunes }], lunes, lunes), 0);
  assert.equal(diasSinVenir({ ultimoTurno: lunes }, '2026-12-20'), 6);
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
