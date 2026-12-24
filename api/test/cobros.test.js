import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ahoraEn, instante, sumarDias } from '../../compartido/fechas.js';
import { crearOperaciones } from '../../compartido/operaciones.js';
import { baseEnMemoria } from '../../whatsapp-web/test/baseEnMemoria.js';
import { atender, fallar } from '../protocolo.js';

const zona = 'America/Argentina/Buenos_Aires';
const hoy = ahoraEn(zona).fecha;
const marca = (d) => ({ toDate: () => d, toMillis: () => d.getTime() });

function preparar(extra = {}, negocio = {}) {
  const fecha = extra.fecha ?? sumarDias(hoy, 5);
  const db = baseEnMemoria({
    'negocios/alma': { nombre: 'Alma', zonaHoraria: zona, ...negocio },
    'usuarios/duenio': { negocioId: 'alma' },
    'usuarios/otro': { negocioId: 'otro' },
    'negocios/alma/turnos/t1': { fecha, hora: 600, duracion: 60, precio: 20000, estado: 'confirmado', token: 'abc', inicio: marca(instante(fecha, 600, zona)), ...extra }
  });
  const operaciones = crearOperaciones({
    db,
    FieldValue: { serverTimestamp: () => 'ahora' },
    Timestamp: { fromDate: marca, now: () => marca(new Date()) },
    fallar,
    linksDe: () => ({})
  });
  const llamar = (nombre, data = {}, uid = 'duenio') =>
    atender({ operaciones, nombre, autorizacion: uid && `Bearer ${uid}`, cuerpo: { data: { negocioId: 'alma', turnoId: 't1', ...data } }, verificarToken: async (t) => ({ uid: t }) });
  return { llamar, turno: () => db.datos.get('negocios/alma/turnos/t1') };
}

const todo = { tipo: 'pago', medio: 'transferencia', monto: 20000 };

test('cobrar antes de la fecha no marca que asistió', async () => {
  const { llamar, turno } = preparar();
  assert.equal((await llamar('cobrarTurno', todo)).estado, 200);
  assert.equal(turno().estado, 'confirmado');
  assert.equal(turno().pago.monto, 20000);
  assert.equal(ahoraEn(zona, turno().pago.cuando.toDate()).fecha, hoy);
  assert.equal((await llamar('cobrarTurno', todo)).estado, 409);
});

test('cobrar cuando el turno ya empezó lo marca como que asistió', async () => {
  const { llamar, turno } = preparar({ fecha: sumarDias(hoy, -1) });
  await llamar('cobrarTurno', todo);
  assert.equal(turno().estado, 'completado');
});

test('la seña queda aparte y después se cobra el resto', async () => {
  const { llamar, turno } = preparar();
  assert.equal((await llamar('cobrarTurno', { tipo: 'sena', medio: 'efectivo', monto: 0 })).estado, 400);
  await llamar('cobrarTurno', { tipo: 'sena', medio: 'efectivo', monto: 5000 });
  assert.equal(turno().sena.monto, 5000);
  assert.equal(turno().pago, undefined);
  assert.equal((await llamar('cobrarTurno', { tipo: 'sena', medio: 'efectivo', monto: 5000 })).estado, 409);
  await llamar('cobrarTurno', { ...todo, monto: 15000 });
  assert.deepEqual([turno().sena.monto, turno().pago.monto, turno().estado], [5000, 15000, 'confirmado']);
});

test('una seña que cubre el precio es un pago completo', async () => {
  const { llamar, turno } = preparar();
  await llamar('cobrarTurno', { tipo: 'sena', medio: 'efectivo', monto: 20000 });
  assert.equal(turno().sena, undefined);
  assert.equal(turno().pago.monto, 20000);
});

test('se quita de a uno o todo junto, y deshacer respeta la fecha', async () => {
  const { llamar, turno } = preparar({ sena: { medio: 'efectivo', monto: 5000 }, pago: { medio: 'tarjeta', monto: 15000 }, estado: 'cancelado' });
  await llamar('quitarCobro', { tipo: 'sena' });
  assert.deepEqual([turno().sena, turno().pago.monto], [null, 15000]);
  const cuando = Date.now() - 3 * 86400000;
  await llamar('cobrarTurno', { tipo: 'sena', medio: 'efectivo', monto: 5000, cuando });
  assert.equal(turno().sena.cuando.toMillis(), cuando);
  await llamar('quitarCobro');
  assert.deepEqual([turno().sena, turno().pago, turno().estado], [null, null, 'cancelado']);
  assert.equal((await llamar('cobrarTurno', todo)).estado, 400);
});

test('solo cobra el equipo del negocio, con la caja en su plan y datos válidos', async () => {
  const { llamar, turno } = preparar();
  assert.equal((await llamar('cobrarTurno', todo, 'otro')).estado, 403);
  assert.equal((await llamar('cobrarTurno', { ...todo, token: 'abc' }, null)).estado, 403);
  assert.equal((await llamar('quitarCobro', { token: 'abc' }, null)).estado, 403);
  assert.equal((await llamar('cobrarTurno', { ...todo, medio: 'toString' })).estado, 400);
  assert.equal((await llamar('cobrarTurno', { ...todo, monto: '20000' })).estado, 400);
  assert.equal((await llamar('cobrarTurno', { ...todo, monto: -1 })).estado, 400);
  assert.equal((await llamar('cobrarTurno', { ...todo, cuando: Date.now() + 86400000 })).estado, 400);
  assert.equal(turno().pago, undefined);
  assert.equal((await preparar({}, { plan: 'basico' }).llamar('cobrarTurno', todo)).estado, 400);
});
