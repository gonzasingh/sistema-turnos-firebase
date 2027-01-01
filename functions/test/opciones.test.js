import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cobroDe } from '../compartido/cobros.js';
import { alternarOpcion, conOpciones, opcionesDe, opcionesPara, precioDesde, publicosDe, variantes } from '../compartido/opciones.js';

const depilacion = {
  id: 'depi',
  nombre: 'Depilación definitiva',
  duracion: 30,
  precio: null,
  opciones: [
    { id: 'axilas', nombre: 'Axilas', para: 'mujeres', precio: 7000, duracion: 15 },
    { id: 'espalda', nombre: 'Espalda', para: 'hombres', precio: 18000, duracion: 45 },
    { id: 'rostro', nombre: 'Rostro', para: '', precio: null, duracion: 30 }
  ]
};

test('la opción elegida pone el nombre, el precio y la duración', () => {
  const axilas = conOpciones(depilacion, 'axilas');
  assert.equal(axilas.nombre, 'Depilación definitiva: Axilas (mujeres)');
  assert.deepEqual([axilas.id, axilas.precio, axilas.duracion], ['depi', 7000, 15]);
  assert.deepEqual(axilas.elegidas, [{ id: 'axilas', nombre: 'Depilación definitiva: Axilas (mujeres)', precio: 7000 }]);
  assert.equal(conOpciones(depilacion, 'rostro').nombre, 'Depilación definitiva: Rostro');
  assert.equal(conOpciones(depilacion, undefined), null);
  assert.equal(conOpciones(depilacion, 'otra'), null);
});

test('un servicio sin opciones sigue igual', () => {
  const corte = { id: 'corte', nombre: 'Corte', duracion: 30, precio: 9000 };
  assert.equal(conOpciones(corte, undefined), corte);
  assert.equal(conOpciones({ ...corte, opciones: [] }, null).precio, 9000);
  assert.equal(conOpciones(corte, 'axilas'), null);
  assert.deepEqual(variantes(corte), [corte]);
});

test('mujeres y hombres ven lo suyo y lo que es para todos', () => {
  const opciones = opcionesDe(depilacion);
  assert.deepEqual(publicosDe(opciones), ['mujeres', 'hombres']);
  assert.deepEqual(opcionesPara(opciones, 'mujeres').map((o) => o.id), ['axilas', 'rostro']);
  assert.deepEqual(opcionesPara(opciones, 'hombres').map((o) => o.id), ['espalda', 'rostro']);
  assert.deepEqual(publicosDe(opciones.slice(0, 1)), ['mujeres']);
  assert.deepEqual(publicosDe(opciones.slice(2)), []);
  assert.equal(precioDesde(opciones), 7000);
  assert.equal(precioDesde(opciones.slice(2)), null);
});

test('la seña sale del precio de la opción', () => {
  const negocio = { cobros: { conectado: true, modo: 'sena', tipo: 'porcentaje', valor: 50 } };
  assert.deepEqual(variantes(depilacion).map((s) => cobroDe(negocio, s)?.monto ?? null), [3500, 9000, null]);
});

test('una opción mal cargada no rompe la agenda', () => {
  const rara = { ...depilacion, opciones: [{ id: 'a', nombre: 'A', para: 'constructor', precio: '7000', duracion: 1e9 }, { id: 'b' }, null] };
  assert.deepEqual(opcionesDe(rara), [{ id: 'a', nombre: 'A', para: '', precio: null, duracion: 30 }]);
  assert.deepEqual(opcionesDe({ opciones: 'x' }), []);
});

test('varias opciones van en un turno: suman precio y duración', () => {
  const zonas = { ...depilacion, opciones: [...depilacion.opciones, { id: 'pierna', nombre: 'Pierna completa', para: 'mujeres', precio: 15000, duracion: 45 }] };
  const dos = conOpciones(zonas, ['pierna', 'axilas', 'axilas']);
  assert.deepEqual([dos.nombre, dos.precio, dos.duracion], ['Depilación definitiva: Axilas, Pierna completa (mujeres)', 22000, 60]);
  assert.deepEqual(dos.elegidas.map((o) => o.nombre), ['Depilación definitiva: Axilas (mujeres)', 'Depilación definitiva: Pierna completa (mujeres)']);
  assert.equal(conOpciones(zonas, ['axilas', 'rostro']).precio, null);
  assert.equal(conOpciones(zonas, ['axilas', 'espalda']), null);
  assert.equal(conOpciones(zonas, ['axilas', 'otra']), null);
  assert.equal(conOpciones(zonas, []), null);
  assert.equal(conOpciones({ ...zonas, variasOpciones: false }, ['axilas', 'pierna']), null);
  assert.equal(conOpciones({ ...zonas, variasOpciones: false }, ['axilas']).precio, 7000);
});

test('tocar una opción la suma o la saca, sin mezclar mujeres y hombres', () => {
  assert.deepEqual(alternarOpcion(depilacion, [], 'axilas'), ['axilas']);
  assert.deepEqual(alternarOpcion(depilacion, ['axilas'], 'rostro'), ['axilas', 'rostro']);
  assert.deepEqual(alternarOpcion(depilacion, ['axilas', 'rostro'], 'axilas'), ['rostro']);
  assert.deepEqual(alternarOpcion(depilacion, ['axilas', 'rostro', 'ya-borrada'], 'espalda'), ['rostro', 'espalda']);
  assert.deepEqual(alternarOpcion({ ...depilacion, variasOpciones: false }, ['axilas'], 'rostro'), ['rostro']);
});
