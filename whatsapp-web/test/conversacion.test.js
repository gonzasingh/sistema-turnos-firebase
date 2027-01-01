import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bloques, claveOcupado } from '../../compartido/agenda.js';
import { leerHora, responder } from '../src/conversacion.js';

const leer = (id) => JSON.parse(readFileSync(new URL(`../../negocios/${id}.json`, import.meta.url), 'utf8'));
// Lunes 14/12/2026 a las 9:00 en Buenos Aires. La barbería abre de martes a sábado.
const ahora = new Date('2026-12-14T12:00:00Z');

function chat(id = 'barberia-norte', extras = {}) {
  const negocio = leer(id);
  const { inicial } = negocio;
  const ocupados = new Set();
  const reservas = [];
  const canceladas = [];
  const base = {
    negocio,
    telefono: '5493511234567',
    nombrePerfil: 'Juan Pérez',
    proximos: [],
    agenda: async () => ({
      servicios: inicial.servicios.map((s, i) => ({ orden: i, activo: true, ...s })),
      equipo: inicial.equipo.map((p, i) => ({ orden: i, activo: true, horario: inicial.horario, ...p })),
      bloqueos: [],
      ocupados
    }),
    reservar: async (d) => reservas.push(d),
    cancelar: async (id) => canceladas.push(id),
    ...extras
  };
  let flujo = null;
  const decir = async (texto, cuando = ahora) => {
    const r = await responder({ ...base, flujo, texto, ahora: cuando });
    flujo = r.flujo;
    return r;
  };
  return { decir, reservas, canceladas, ocupados, flujo: () => flujo };
}

async function hastaConfirmar(c) {
  await c.decir('Hola, quiero un turno');
  await c.decir('1');
  await c.decir('1');
  await c.decir('1');
  await c.decir('17:30');
  return c.decir('sí');
}

test('reserva completa', async () => {
  const c = chat();
  assert.match((await c.decir('Hola, quiero un turno')).respuesta, /¿Qué necesitás\?[\s\S]*\*1\* Corte \(30 min\)/);
  assert.match((await c.decir('1')).respuesta, /¿Con quién\?[\s\S]*Me da igual/);
  assert.match((await c.decir('1')).respuesta, /¿Qué día\?\n\n\*1\* Mañana/);
  assert.match((await c.decir('1')).respuesta, /martes 15 de diciembre[\s\S]*17:30/);
  assert.match((await c.decir('17:30')).respuesta, /Juan Pérez/);
  assert.match((await c.decir('sí')).respuesta, /Revisá tu turno/);
  const fin = await c.decir('si');
  assert.equal(fin.respuesta, null);
  assert.equal(fin.flujo, null);
  assert.deepEqual(c.reservas, [{
    negocioId: 'barberia-norte',
    servicioId: 'corte',
    personaId: 'leo',
    fecha: '2026-12-15',
    hora: 1050,
    cliente: { nombre: 'Juan Pérez', telefono: '5493511234567', extra: null }
  }]);
});

test('no ofrece horarios ocupados', async () => {
  const c = chat();
  bloques(1050, 30).forEach((m) => c.ocupados.add(claveOcupado('leo', '2026-12-15', m)));
  await c.decir('turno');
  await c.decir('1');
  await c.decir('1');
  assert.doesNotMatch((await c.decir('1')).respuesta, /17:30/);
  assert.match((await c.decir('17:30')).respuesta, /no está en la lista/);
  assert.match((await c.decir('18:00')).respuesta, /A nombre de quién/);
});

test('si el horario se ocupa al confirmar, vuelve a ofrecer horas', async () => {
  const error = Object.assign(new Error('Alguien reservó ese horario recién. Elegí otro.'), { codigo: 'ALREADY_EXISTS' });
  const c = chat('barberia-norte', { reservar: async () => { throw error; } });
  await hastaConfirmar(c);
  const r = await c.decir('si');
  assert.match(r.respuesta, /Alguien reservó[\s\S]*Horarios libres/);
  assert.equal(r.flujo.paso, 'hora');
});

test('con seña manda el link de pago en vez de dar el turno por confirmado', async () => {
  const pago = { tipo: 'sena', monto: 6600, link: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=x' };
  const c = chat('barberia-norte', { reservar: async () => ({ turnoId: 't1', pago }) });
  await hastaConfirmar(c);
  const r = await c.decir('si');
  assert.match(r.respuesta, /pagá la seña de \$6\.600 con Mercado Pago:\nhttps:\/\/www\.mercadopago\.com\.ar/);
  assert.doesNotMatch(r.respuesta, /quedó confirmado/);
  assert.equal(r.flujo, null);

  const sinCobro = chat('barberia-norte', { reservar: async () => { throw Object.assign(new Error('Este negocio pide una seña y ahora no se puede pagar online. Escribile al negocio.'), { codigo: 'FAILED_PRECONDITION' }); } });
  await hastaConfirmar(sinCobro);
  const r2 = await sinCobro.decir('si');
  assert.match(r2.respuesta, /pide una seña/);
  assert.equal(r2.flujo, null);
});

test('si la reserva falla, conserva los datos para reintentar', async () => {
  const c = chat('barberia-norte', { reservar: async () => { throw new Error('sin red'); } });
  await hastaConfirmar(c);
  const r = await c.decir('si');
  assert.match(r.respuesta, /No pude reservar/);
  assert.equal(r.flujo.paso, 'confirmar');
});

test('volver, salir y vencimiento', async () => {
  const c = chat();
  await c.decir('turno');
  await c.decir('1');
  assert.match((await c.decir('0')).respuesta, /¿Qué necesitás\?/);
  assert.equal((await c.decir('salir')).flujo, null);
  await c.decir('turno');
  const tarde = await c.decir('1', new Date(ahora.getTime() + 31 * 60000));
  assert.equal(tarde.saludo, true);
});

test('pide el dato extra y muestra otros días', async () => {
  const c = chat('taller-ruiz');
  await c.decir('turno');
  await c.decir('1');
  await c.decir('1');
  const dias = await c.decir('8');
  assert.match(dias.respuesta, /Ver otros días/);
  assert.equal(dias.flujo.pagina, 1);
  await c.decir('1');
  await c.decir('09:00');
  assert.match((await c.decir('Ana')).respuesta, /Vehículo y patente/);
  assert.match((await c.decir('Gol AB123CD')).respuesta, /Ana · Gol AB123CD/);
});

const martes = { id: 't1', fecha: '2026-12-15', hora: 600, servicioNombre: 'Corte' };
const viernes = { id: 't2', fecha: '2026-12-18', hora: 660, servicioNombre: 'Barba' };

test('mensajes comunes reciben el saludo; cambiar explica cómo', async () => {
  assert.match((await chat().decir('hola')).respuesta, /escribí \*turno\*/);
  const r = await chat('barberia-norte', { proximos: [martes] }).decir('quiero cambiar mi turno');
  assert.match(r.respuesta, /primero escribí \*cancelar\*/);
  assert.equal(r.flujo, null);
});

test('cancelar pide confirmación', async () => {
  const c = chat('barberia-norte', { proximos: [martes] });
  assert.match((await c.decir('quiero cancelar mi turno')).respuesta, /¿Cancelo tu turno del martes 15 de diciembre a las 10:00/);
  assert.match((await c.decir('mmm')).respuesta, /\*sí\*/);
  const r = await c.decir('sí');
  assert.equal(r.respuesta, null);
  assert.equal(r.flujo, null);
  assert.deepEqual(c.canceladas, ['t1']);
});

test('con dos turnos se elige cuál, y se puede desistir', async () => {
  const c = chat('barberia-norte', { proximos: [martes, viernes] });
  assert.match((await c.decir('cancelar')).respuesta, /\*2\* viernes 18/);
  assert.match((await c.decir('2')).respuesta, /viernes 18/);
  assert.match((await c.decir('no')).respuesta, /no cancelé nada/);
  assert.deepEqual(c.canceladas, []);
  assert.match((await chat().decir('cancelar')).respuesta, /No encontré turnos/);
});

test('leer la hora escrita de varias formas', () => {
  assert.deepEqual(['17:30', '17.30', '1730', '930', '17', '17 hs', 'a las 9', '25:00', 'mañana'].map(leerHora), [1050, 1050, 1050, 570, 1020, 1020, 540, null, null]);
});

test('si el servicio tiene opciones, pregunta cuál antes de seguir', async () => {
  const { inicial } = leer('barberia-norte');
  const depi = {
    id: 'depi',
    nombre: 'Depilación',
    duracion: 30,
    opciones: [
      { id: 'axilas', nombre: 'Axilas', para: 'mujeres', precio: 7000, duracion: 15 },
      { id: 'espalda', nombre: 'Espalda', para: 'hombres', precio: 18000, duracion: 45 },
      { id: 'pecho', nombre: 'Pecho', para: 'hombres', precio: 10000, duracion: 30 }
    ]
  };
  const c = chat('barberia-norte', {
    agenda: async () => ({
      servicios: [depi, ...inicial.servicios],
      equipo: inicial.equipo.map((p) => ({ activo: true, horario: inicial.horario, ...p })),
      bloqueos: [],
      ocupados: new Set()
    })
  });
  const inicio = (await c.decir('turno')).respuesta;
  const numero = /\*(\d)\* Depilación/.exec(inicio)[1];
  assert.match((await c.decir(numero)).respuesta, /\*1\* Axilas \(mujeres\) · 15 min · \$7\.000\n\*2\* Espalda \(hombres\) · 45 min · \$18\.000/);
  assert.match((await c.decir('9')).respuesta, /número de la opción/);
  assert.match((await c.decir('1, 2')).respuesta, /mujeres y de hombres/);
  assert.match((await c.decir('2')).respuesta, /¿Con quién\?/);
  assert.match((await c.decir('0')).respuesta, /¿cuál querés\?/);
  await c.decir('2 y 3');
  await c.decir('1');
  await c.decir('1');
  await c.decir('17:00');
  assert.match((await c.decir('sí')).respuesta, /📌 Depilación: Espalda, Pecho \(hombres\)/);
  await c.decir('sí');
  assert.equal(c.reservas[0].servicioId, 'depi');
  assert.deepEqual(c.reservas[0].opcionIds, ['espalda', 'pecho']);
});
