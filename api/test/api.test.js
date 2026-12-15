import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ahoraEn, diaSemana, sumarDias } from '../../compartido/fechas.js';
import { crearOperaciones } from '../../compartido/operaciones.js';
import { baseEnMemoria } from '../../whatsapp-web/test/baseEnMemoria.js';
import { crearCalendario } from '../calendario.js';
import { crearPedidos } from '../pedidos.js';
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

test('pedir un turnero guarda un pedido por teléfono y descarta robots', async () => {
  const db = baseEnMemoria({});
  const operaciones = crearPedidos({ db, FieldValue: { serverTimestamp: () => 'ahora' }, fallar });
  const pedir = (data) => atender({ operaciones, nombre: 'pedirTurnero', cuerpo: { data } });
  const datos = { nombre: 'Ana', negocio: 'Uñas Ana', rubro: 'unias', telefono: '11 2345 6789', mensaje: '' };

  assert.equal((await pedir(datos)).estado, 200);
  assert.equal((await pedir({ ...datos, negocio: 'Uñas de Ana' })).estado, 200);
  assert.equal(db.datos.size, 1);
  const [ruta, guardado] = [...db.datos][0];
  assert.equal(ruta, 'pedidos/5491123456789');
  assert.equal(guardado.negocio, 'Uñas de Ana');

  assert.equal((await pedir({ ...datos, telefono: '11 9999 8888', sitio: 'http://spam' })).estado, 200);
  assert.equal((await pedir({ ...datos, telefono: '12' })).estado, 400);
  assert.equal((await pedir({ ...datos, nombre: '' })).estado, 400);
  assert.equal((await pedir({ ...datos, telefono: '11 7777 6666', rubro: 'cualquiera' })).estado, 200);
  assert.equal(db.datos.get('pedidos/5491177776666').rubro, 'general');
  assert.equal(db.datos.size, 2);

  for (let i = 0; i < 98; i++) db.datos.set(`pedidos/relleno-${i}`, {});
  assert.equal((await pedir({ ...datos, telefono: '11 5555 4444' })).estado, 429);
  assert.equal((await pedir(datos)).estado, 200);
});

test('un aviso apagado no se programa ni se reintenta', async () => {
  const { db, llamar } = preparar();
  db.datos.set('negocios/barberia-norte', { ...negocio, avisos: { confirmacion: false, recordatorio2: false } });
  assert.equal((await llamar('reservar', pedido)).estado, 200);
  const tipos = () => [...db.datos].filter(([k]) => k.includes('/mensajes/')).map(([, m]) => m.tipo);
  assert.deepEqual(tipos(), ['recordatorio24']);

  db.datos.set('negocios/barberia-norte/mensajes/m1', { estado: 'fallido', via: 'web', tipo: 'confirmacion' });
  const reintento = await llamar('reintentarMensaje', { negocioId: negocio.id, mensajeId: 'm1' }, 'Bearer bueno');
  assert.equal(reintento.estado, 400);

  db.datos.set('negocios/barberia-norte', { ...negocio, avisos: { activos: false } });
  const antes = tipos().length;
  assert.equal((await llamar('reservar', { ...pedido, hora: 780 })).estado, 200);
  assert.equal(tipos().length, antes);
});

test('el plan Básico solo programa la confirmación; la prueba trae todo', async () => {
  const { db, llamar } = preparar();
  const tipos = () => [...db.datos].filter(([k]) => k.includes('/mensajes/')).map(([, m]) => m.tipo).sort();
  db.datos.set('negocios/barberia-norte', { ...negocio, plan: 'basico' });
  assert.equal((await llamar('reservar', pedido)).estado, 200);
  assert.deepEqual(tipos(), ['confirmacion']);

  db.datos.set('negocios/barberia-norte', { ...negocio, plan: 'prueba', pruebaHasta: marca(new Date(Date.now() - 86400000)) });
  assert.equal((await llamar('reservar', { ...pedido, hora: 780 })).estado, 200);
  assert.deepEqual(tipos(), ['confirmacion', 'confirmacion', 'recordatorio2', 'recordatorio24']);
});

test('el Básico tiene tope de turnos por mes; los cancelados no cuentan', async () => {
  const { db, llamar } = preparar();
  db.datos.set('negocios/barberia-norte', { ...negocio, plan: 'basico' });
  const mes = fecha.slice(0, 7);
  for (let i = 0; i < 100; i++) db.datos.set(`negocios/barberia-norte/turnos/viejo${i}`, { fecha: `${mes}-01`, estado: i ? 'completado' : 'cancelado' });
  assert.equal((await llamar('reservar', pedido)).estado, 200);
  const lleno = await llamar('reservar', { ...pedido, hora: 780, cliente: { nombre: 'Ana', telefono: '3517654321' } });
  assert.equal(lleno.estado, 429);
  assert.match(lleno.cuerpo.error.message, /no quedan turnos/);
  assert.match((await llamar('reservar', { ...pedido, hora: 780 }, 'Bearer bueno')).cuerpo.error.message, /100 turnos del plan Básico/);
  db.datos.set('negocios/barberia-norte', { ...negocio, plan: 'pro' });
  assert.equal((await llamar('reservar', { ...pedido, hora: 780 }, 'Bearer bueno')).estado, 200);
});

test('el Básico solo deja reservar los primeros 5 servicios', async () => {
  const { db, llamar } = preparar();
  db.datos.set('negocios/barberia-norte', { ...negocio, plan: 'basico' });
  for (let i = 0; i < 5; i++) db.datos.set(`negocios/barberia-norte/servicios/extra${i}`, { nombre: `Extra ${i}`, duracion: 30, activo: true, orden: i });
  const fuera = await llamar('reservar', pedido);
  assert.equal(fuera.estado, 404);
  assert.equal((await llamar('reservar', { ...pedido, servicioId: 'extra0' })).estado, 200);
  db.datos.set('negocios/barberia-norte', { ...negocio, plan: 'prueba' });
  assert.equal((await llamar('reservar', { ...pedido, hora: 780 })).estado, 200);
});

test('el pedido guarda el plan solo si existe', async () => {
  const db = baseEnMemoria({});
  const operaciones = crearPedidos({ db, FieldValue: { serverTimestamp: () => 'ahora' }, fallar });
  const pedir = (data) => atender({ operaciones, nombre: 'pedirTurnero', cuerpo: { data } });
  await pedir({ nombre: 'Ana', negocio: 'Uñas Ana', telefono: '11 2345 6789', plan: 'pro' });
  await pedir({ nombre: 'Bea', negocio: 'Uñas Bea', telefono: '11 2345 6780', plan: 'gratis' });
  assert.equal(db.datos.get('pedidos/5491123456789').plan, 'pro');
  assert.equal(db.datos.get('pedidos/5491123456780').plan, null);
});

test('el calendario del negocio: link privado, solo turnos vigentes y se puede cambiar', async () => {
  const { db, llamar } = preparar();
  const calendario = crearCalendario({ db, FieldValue: { serverTimestamp: () => 'ahora' }, fallar, direccion: () => 'https://web' });
  const pedirLink = (data, autorizacion) =>
    atender({ operaciones: calendario.operaciones, nombre: 'calendarioDelNegocio', autorizacion, cuerpo: { data }, verificarToken: async (t) => ({ uid: t === 'bueno' ? 'duenio' : 'otro' }) });
  db.datos.set('usuarios/otro', { negocioId: 'otro-negocio' });

  assert.equal((await pedirLink({ negocioId: negocio.id })).estado, 403);
  assert.equal((await pedirLink({ negocioId: negocio.id }, 'Bearer ajeno')).estado, 403);
  const { url } = (await pedirLink({ negocioId: negocio.id }, 'Bearer bueno')).cuerpo.result;
  assert.match(url, /^https:\/\/web\/api\/calendario\/[A-Za-z0-9_-]{32}\.ics$/);
  assert.equal((await pedirLink({ negocioId: negocio.id }, 'Bearer bueno')).cuerpo.result.url, url);

  const archivo = url.split('/').at(-1);
  await llamar('reservar', pedido);
  const cancelado = (await llamar('reservar', { ...pedido, hora: 780, cliente: { nombre: 'Ana; Paz', telefono: '3517654321' } })).cuerpo.result;
  await llamar('cancelarTurno', { negocioId: negocio.id, turnoId: cancelado.id, token: cancelado.token });
  const ics = await calendario.armarCalendario(archivo);
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 1);
  assert.match(ics, /SUMMARY:.* · Juan/);
  assert.doesNotMatch(ics, /Ana/);
  assert.ok(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75));

  const nuevo = (await pedirLink({ negocioId: negocio.id, nuevo: true }, 'Bearer bueno')).cuerpo.result.url;
  assert.notEqual(nuevo, url);
  assert.equal(await calendario.armarCalendario(archivo), null);
  assert.ok(await calendario.armarCalendario(nuevo.split('/').at(-1)));
  assert.equal(await calendario.armarCalendario('../usuarios/duenio'), null);
});
