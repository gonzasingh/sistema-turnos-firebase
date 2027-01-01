import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ahoraEn, diaSemana, sumarDias } from '../../compartido/fechas.js';
import { crearReservas } from '../../compartido/reservas.js';
import { baseEnMemoria } from './baseEnMemoria.js';

const config = JSON.parse(readFileSync(new URL('../../negocios/barberia-norte.json', import.meta.url), 'utf8'));
const { inicial, logo, ...negocio } = config;
// Un miércoles de la semana que viene, para que la ventana de reserva siempre lo acepte.
let fecha = sumarDias(ahoraEn(negocio.zonaHoraria).fecha, 2);
while (diaSemana(fecha) !== 3) fecha = sumarDias(fecha, 1);

function preparar() {
  const semilla = {};
  inicial.servicios.forEach((s) => (semilla[`negocios/${negocio.id}/servicios/${s.id}`] = { activo: true, ...s }));
  inicial.equipo.forEach((p) => (semilla[`negocios/${negocio.id}/equipo/${p.id}`] = { activo: true, horario: inicial.horario, ...p }));
  const db = baseEnMemoria(semilla);
  const reservas = crearReservas({
    db,
    FieldValue: { serverTimestamp: () => 'ahora', increment: (n) => n },
    Timestamp: { fromDate: (d) => ({ toDate: () => d, toMillis: () => d.getTime() }) },
    fallar: (codigo, mensaje) => Object.assign(new Error(mensaje), { codigo }),
    linksDe: () => ({ link: null, linkReservas: null })
  });
  const de = (coleccion) => [...db.datos].filter(([k]) => k.startsWith(`negocios/${negocio.id}/${coleccion}/`)).map(([k, v]) => ({ id: k.split('/').at(-1), ...v }));
  return { db, reservas, de };
}

const pedido = (telefono = '5493511234567') => ({
  servicioId: 'corte',
  personaId: 'leo',
  fecha,
  hora: 660,
  cliente: { nombre: 'Juan', telefono }
});

test('reservar bloquea el horario y programa los avisos sin links', async () => {
  const { reservas, de } = preparar();
  await reservas.crearTurno(negocio, pedido());
  assert.equal(de('turnos')[0].estado, 'confirmado');
  assert.equal(de('ocupados').length, 2);
  const mensajes = de('mensajes');
  assert.deepEqual(mensajes.map((m) => m.tipo), ['confirmacion', 'recordatorio24', 'recordatorio2']);
  for (const m of mensajes) {
    assert.doesNotMatch(m.texto, /http|null|undefined/);
    assert.match(m.texto, /\*cancelar\*/);
  }
});

test('no permite dos personas en el mismo horario', async () => {
  const { reservas } = preparar();
  await reservas.crearTurno(negocio, pedido());
  await assert.rejects(reservas.crearTurno(negocio, pedido('5493517654321')), { codigo: 'already-exists' });
});

test('respeta el máximo de turnos por cliente', async () => {
  const { reservas } = preparar();
  await reservas.crearTurno(negocio, pedido());
  await reservas.crearTurno(negocio, { ...pedido(), hora: 720 });
  await assert.rejects(reservas.crearTurno(negocio, { ...pedido(), hora: 780 }), { codigo: 'resource-exhausted' });
});

test('cancelar libera el horario, anula recordatorios y avisa', async () => {
  const { db, reservas, de } = preparar();
  const { turnoId, turno } = await reservas.crearTurno(negocio, pedido());
  await reservas.cancelarTurno(negocio, db.doc(`negocios/${negocio.id}/turnos/${turnoId}`), turno);
  assert.equal(de('turnos')[0].estado, 'cancelado');
  assert.equal(de('ocupados').length, 0);
  const pendientes = de('mensajes').filter((m) => m.estado === 'pendiente');
  assert.deepEqual(pendientes.map((m) => m.tipo), ['cancelacion']);
  assert.match(pendientes[0].texto, /escribí \*turno\*/);
  await reservas.crearTurno(negocio, pedido('5493517654321'));
});

test('un servicio con opciones se reserva con el precio y la duración de la elegida', async () => {
  const { db, reservas, de } = preparar();
  db.datos.set(`negocios/${negocio.id}/servicios/depi`, {
    nombre: 'Depilación',
    duracion: 30,
    precio: null,
    activo: true,
    opciones: [
      { id: 'axilas', nombre: 'Axilas', para: 'mujeres', precio: 7000, duracion: 15 },
      { id: 'espalda', nombre: 'Espalda', para: 'hombres', precio: 18000, duracion: 45 }
    ]
  });
  const depi = { ...pedido(), servicioId: 'depi' };
  await assert.rejects(reservas.crearTurno(negocio, depi), { codigo: 'invalid-argument', message: 'Elegí una opción de Depilación' });
  await assert.rejects(reservas.crearTurno(negocio, { ...depi, opcionId: 'otra' }), { codigo: 'not-found' });
  await reservas.crearTurno(negocio, { ...depi, opcionId: 'espalda' });
  const [turno] = de('turnos');
  assert.deepEqual(
    [turno.servicioId, turno.opcionId, turno.servicioNombre, turno.precio, turno.duracion],
    ['depi', 'espalda', 'Depilación: Espalda (hombres)', 18000, 45]
  );
  assert.equal(de('ocupados').length, 3);
  assert.match(de('mensajes')[0].texto, /Depilación: Espalda \(hombres\)/);
});
