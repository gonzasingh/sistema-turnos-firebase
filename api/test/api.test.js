import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ahoraEn, diaSemana, sumarDias } from '../../compartido/fechas.js';
import { crearOperaciones } from '../../compartido/operaciones.js';
import { baseEnMemoria } from '../../whatsapp-web/test/baseEnMemoria.js';
import { atender, fallar } from '../protocolo.js';

const { inicial, logo, ...negocio } = JSON.parse(readFileSync(new URL('../../negocios/barberia-norte.json', import.meta.url), 'utf8'));
let fecha = sumarDias(ahoraEn(negocio.zonaHoraria).fecha, 2);
while (diaSemana(fecha) !== 3) fecha = sumarDias(fecha, 1);

const marca = (d) => ({ toDate: () => d, toMillis: () => d.getTime() });

function preparar() {
  const semilla = { [`negocios/${negocio.id}`]: negocio, 'usuarios/duenio': { negocioId: negocio.id } };
  inicial.servicios.forEach((s) => (semilla[`negocios/${negocio.id}/servicios/${s.id}`] = { activo: true, ...s }));
  inicial.equipo.forEach((p) => (semilla[`negocios/${negocio.id}/equipo/${p.id}`] = { activo: true, horario: inicial.horario, ...p }));
  const db = baseEnMemoria(semilla);
  const operaciones = crearOperaciones({
    db,
    FieldValue: { serverTimestamp: () => 'ahora', increment: (n) => n, arrayUnion: (x) => [x] },
    Timestamp: { fromDate: marca, now: () => marca(new Date()) },
    fallar,
    linksDe: (n, id, token) => ({ link: `https://web/${n.id}/turno/${id}?t=${token}`, linkReservas: `https://web/${n.id}` })
  });
  const llamar = (nombre, data, autorizacion) =>
    atender({ operaciones, nombre, autorizacion, cuerpo: { data }, verificarToken: async (t) => (t === 'bueno' ? { uid: 'duenio' } : Promise.reject(new Error('no'))) });
  return { db, llamar };
}

const pedido = { negocioId: 'barberia-norte', servicioId: 'corte', personaId: 'leo', fecha, hora: 660, cliente: { nombre: 'Juan', telefono: '3511234567' } };

test('reservar, ver, cambiar y cancelar con el link', async () => {
  const { db, llamar } = preparar();
  const alta = await llamar('reservar', pedido);
  assert.equal(alta.estado, 200);
  const { id: turnoId, token, link } = alta.cuerpo.result;
  assert.match(link, /^https:\/\/web\/barberia-norte\/turno\//);
  const clave = { negocioId: negocio.id, turnoId, token };

  assert.equal((await llamar('verTurno', clave)).cuerpo.result.modificable, true);
  assert.equal((await llamar('cambiarTurno', { ...clave, fecha, hora: 720, personaId: 'leo' })).cuerpo.result.hora, 720);
  assert.equal((await llamar('cancelarTurno', clave)).cuerpo.result.ok, true);
  assert.equal(db.datos.get(`negocios/barberia-norte/turnos/${turnoId}`).estado, 'cancelado');
  assert.equal([...db.datos.keys()].filter((k) => k.includes('/ocupados/')).length, 0);
});

test('sin el token no se puede tocar un turno ajeno; el negocio sí', async () => {
  const { llamar } = preparar();
  const turnoId = (await llamar('reservar', pedido)).cuerpo.result.id;
  const ajeno = await llamar('cancelarTurno', { negocioId: negocio.id, turnoId, token: 'otro' });
  assert.equal(ajeno.estado, 403);
  assert.equal(ajeno.cuerpo.error.status, 'PERMISSION_DENIED');
  assert.equal((await llamar('cancelarTurno', { negocioId: negocio.id, turnoId }, 'Bearer bueno')).estado, 200);
});

test('reintentar un mensaje es solo para el negocio', async () => {
  const { db, llamar } = preparar();
  db.datos.set('negocios/barberia-norte/mensajes/m1', { estado: 'fallido', via: 'web' });
  const datos = { negocioId: negocio.id, mensajeId: 'm1' };
  assert.equal((await llamar('reintentarMensaje', datos)).estado, 403);
  assert.equal((await llamar('reintentarMensaje', datos, 'Bearer bueno')).cuerpo.result.estado, 'pendiente');
});

test('errores del protocolo', async () => {
  const { llamar } = preparar();
  assert.equal((await llamar('toString', {})).estado, 404);
  assert.equal((await llamar('reservar', pedido, 'Bearer malo')).estado, 401);
  assert.equal((await llamar('reservar', { ...pedido, negocioId: 'barberia-norte/privado/whatsapp' })).estado, 400);
  await llamar('reservar', pedido);
  const repetido = await llamar('reservar', pedido);
  assert.equal(repetido.estado, 409);
  assert.match(repetido.cuerpo.error.message, /recién/);
});
