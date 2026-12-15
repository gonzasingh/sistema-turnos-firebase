import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finDePrueba, mesDe, planDe, serviciosEnPlan, topeEquipo, topeTurnosMes } from '../compartido/planes.js';
import { enviaAviso } from '../compartido/mensajes.js';
import { nuevoNegocio } from '../compartido/negocio.js';

const DIA = 86400000;

test('un turnero sin plan sigue con todo', () => {
  assert.equal(planDe({}).id, 'pro');
  assert.equal(planDe({ plan: 'cualquiera' }).reportes, true);
  assert.equal(topeEquipo({}), null);
});

test('el Básico no trae recordatorios, chat, comisiones ni reportes', () => {
  const n = { plan: 'basico', whatsapp: { via: 'web' } };
  assert.equal(topeEquipo(n), 3);
  assert.equal(enviaAviso(n, 'confirmacion'), true);
  assert.equal(enviaAviso(n, 'cancelacion'), true);
  assert.equal(enviaAviso(n, 'recordatorio24'), false);
  assert.equal(enviaAviso(n, 'recordatorio2'), false);
  assert.equal(enviaAviso(n, 'respuesta'), false);
  assert.equal(planDe(n).comisiones, false);
  assert.equal(enviaAviso({ plan: 'pro' }, 'respuesta'), true);
});

test('la prueba dura 30 días, trae lo del Pro y avisa cuando vence', () => {
  const ahora = Date.UTC(2026, 11, 14, 12);
  const nuevo = nuevoNegocio({ id: 'x', nombre: 'X', rubro: 'general', ahora });
  assert.equal(nuevo.plan, 'prueba');
  assert.equal(nuevo.pruebaHasta.getTime(), finDePrueba(ahora).getTime());
  const p = planDe(nuevo, ahora);
  assert.equal(p.dias, 30);
  assert.equal(p.recordatorios, true);
  assert.equal(p.vencida, false);
  assert.equal(planDe(nuevo, ahora + 30 * DIA).vencida, true);
  assert.equal(planDe({ plan: 'prueba', pruebaHasta: { toMillis: () => ahora + 2.5 * DIA } }, ahora).dias, 3);
  assert.equal(nuevoNegocio({ id: 'y', nombre: 'Y', rubro: 'general', plan: 'basico' }).pruebaHasta, null);
});

test('el Básico muestra 5 servicios en el orden del panel y tiene tope de 100 turnos', () => {
  const servicios = Array.from({ length: 7 }, (_, i) => ({ id: `s${i}`, nombre: `S${i}`, orden: 6 - i, activo: i !== 3 }));
  assert.deepEqual(serviciosEnPlan({ plan: 'basico' }, servicios).map((s) => s.id), ['s6', 's5', 's4', 's2', 's1']);
  assert.equal(serviciosEnPlan({ plan: 'pro' }, servicios).length, 6);
  assert.equal(topeTurnosMes({ plan: 'basico' }), 100);
  assert.equal(topeTurnosMes({ plan: 'prueba' }), null);
});

test('el mes de una fecha va del 1 al 1 del siguiente', () => {
  assert.deepEqual(mesDe('2026-12-14'), { desde: '2026-12-01', hasta: '2027-01-01' });
  assert.deepEqual(mesDe('2027-02-28'), { desde: '2027-02-01', hasta: '2027-03-01' });
});
