import { test } from 'node:test';
import assert from 'node:assert/strict';
import { libresDelDia, claveOcupado, bloques, primerMinutoReservable, validarHorario } from '../compartido/agenda.js';
import { instante, ahoraEn, sumarDias } from '../compartido/fechas.js';
import { normalizarTelefono, telefonoLegible } from '../compartido/telefono.js';
import { armarMensaje, recordatoriosPara, PLANTILLAS } from '../compartido/mensajes.js';

const horario = { lun: [{ desde: '09:00', hasta: '12:00' }], mar: [], mie: [], jue: [], vie: [], sab: [], dom: [] };
const personas = [{ id: 'a', horario }, { id: 'b', horario }];
const servicio = { id: 's', duracion: 60 };
const lunes = '2026-12-14';

test('libres sin ocupados', () => {
  const r = libresDelDia({ fecha: lunes, servicio, personas, bloqueos: [], ocupados: new Set(), intervalo: 30 });
  assert.deepEqual(r.map((x) => x.min), [540, 570, 600, 630, 660]);
  assert.deepEqual(r[0].personas, ['a', 'b']);
});

test('ocupado bloquea solo a esa persona y los solapados', () => {
  const ocupados = new Set(bloques(600, 30).map((m) => claveOcupado('a', lunes, m)));
  const r = libresDelDia({ fecha: lunes, servicio, personas, bloqueos: [], ocupados, intervalo: 30 });
  const a = r.filter((x) => x.personas.includes('a')).map((x) => x.min);
  assert.deepEqual(a, [540, 630, 660]);
  assert.equal(r.find((x) => x.min === 570).personas.join(), 'b');
});

test('bloqueo de todo el negocio y bloqueo parcial', () => {
  assert.equal(libresDelDia({ fecha: lunes, servicio, personas, bloqueos: [{ desde: lunes, hasta: lunes }], ocupados: new Set(), intervalo: 30 }).length, 0);
  const r = libresDelDia({ fecha: lunes, servicio, personas, bloqueos: [{ desde: lunes, hasta: lunes, personaId: 'b', horaDesde: '09:00', horaHasta: '10:30' }], ocupados: new Set(), intervalo: 30 });
  assert.deepEqual(r.find((x) => x.min === 570).personas, ['a']);
  assert.deepEqual(r.find((x) => x.min === 630).personas, ['a', 'b']);
});

test('instante respeta la zona', () => {
  assert.equal(instante('2026-12-14', 9 * 60, 'America/Argentina/Buenos_Aires').toISOString(), '2026-12-14T12:00:00.000Z');
  assert.equal(instante('2026-07-01', 0, 'Europe/Madrid').toISOString(), '2026-06-30T22:00:00.000Z');
});

test('primer minuto reservable', () => {
  const negocio = { zonaHoraria: 'America/Argentina/Buenos_Aires', reservas: { anticipacionMin: 90 } };
  const ahora = new Date('2026-12-14T13:10:00Z');
  assert.equal(primerMinutoReservable('2026-12-14', negocio, ahora), 10 * 60 + 10 + 90);
  assert.equal(primerMinutoReservable('2026-12-15', negocio, ahora), -1);
  assert.equal(primerMinutoReservable('2026-12-13', negocio, ahora), Infinity);
  const tarde = new Date('2026-12-15T02:30:00Z');
  assert.equal(primerMinutoReservable('2026-12-14', negocio, tarde), Infinity);
  assert.equal(primerMinutoReservable('2026-12-15', negocio, tarde), 60);
});

test('teléfonos argentinos', () => {
  assert.equal(normalizarTelefono('0383 15 470-9315'), '5493834709315');
  assert.equal(normalizarTelefono('+54 9 383 470 9315'), '5493834709315');
  assert.equal(normalizarTelefono('11 2345 6789'), '5491123456789');
  assert.equal(normalizarTelefono('011 15 2345 6789'), '5491123456789');
  assert.equal(normalizarTelefono('543834709315'), '5493834709315');
  assert.equal(normalizarTelefono('123'), '');
  assert.equal(telefonoLegible('5493834709315'), '+54 9 383 470-9315');
  assert.equal(telefonoLegible('5491123456789'), '+54 9 11 2345-6789');
});

test('recordatorios', () => {
  const ahora = new Date('2026-12-14T12:00:00Z');
  assert.deepEqual(recordatoriosPara(new Date('2026-12-16T12:00:00Z'), ahora).map((r) => r.tipo), ['recordatorio24', 'recordatorio2']);
  assert.deepEqual(recordatoriosPara(new Date('2026-12-14T20:00:00Z'), ahora).map((r) => r.tipo), ['recordatorio2']);
  assert.deepEqual(recordatoriosPara(new Date('2026-12-14T14:30:00Z'), ahora).map((r) => r.tipo), []);
});

test('mensajes y plantillas tienen la misma cantidad de parámetros', () => {
  const turno = { cliente: { nombre: 'Ana Pérez' }, fecha: '2026-12-15', hora: 600, servicioNombre: 'Corte', personaNombre: 'Leo' };
  const negocio = { nombre: 'Barbería Norte', direccion: 'San Martín 620' };
  const cuenta = (t) => new Set(t.match(/\{\{\d+\}\}/g)).size;
  for (const [tipo, plantilla] of [['confirmacion', 'confirmacion'], ['recordatorio24', 'recordatorio'], ['recordatorio2', 'recordatorio'], ['cambio', 'cambio'], ['cancelacion', 'cancelacion']]) {
    const m = armarMensaje(tipo, { negocio, turno, link: 'https://x/t', linkReservas: 'https://x', hoy: '2026-12-14' });
    assert.equal(m.parametros.length, cuenta(PLANTILLAS[plantilla].texto), tipo);
    assert.ok(m.texto.includes('Ana'));
  }
});

test('validar horario', () => {
  assert.equal(validarHorario(horario), null);
  assert.ok(validarHorario({ lun: [{ desde: '10:00', hasta: '09:00' }] }));
  assert.ok(validarHorario({ lun: [{ desde: '09:00', hasta: '12:00' }, { desde: '11:00', hasta: '13:00' }] }));
});
