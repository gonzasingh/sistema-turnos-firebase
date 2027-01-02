import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crearAgente } from '../../compartido/agente.js';
import { crearCofre } from '../../compartido/cofre.js';
import { ahoraEn, diaSemana, sumarDias } from '../../compartido/fechas.js';
import { paraBorrar, restoDeCharla } from '../../compartido/limpieza.js';
import { crearOperaciones } from '../../compartido/operaciones.js';
import { crearReservas } from '../../compartido/reservas.js';
import { crearMeta } from '../meta.js';
import { fallar } from '../protocolo.js';
import { FieldValue, Timestamp, crearMemoria } from './memoria.js';

const { inicial, logo, ...negocio } = JSON.parse(readFileSync(new URL('../../negocios/barberia-norte.json', import.meta.url), 'utf8'));
let fecha = sumarDias(ahoraEn(negocio.zonaHoraria).fecha, 2);
while (diaSemana(fecha) !== 3) fecha = sumarDias(fecha, 1);

const HORA = 3600000;
const BASE = `negocios/${negocio.id}`;
const DUENIO = { uid: 'duenio' };
const hace = (horas) => Timestamp.fromMillis(Date.now() - horas * HORA);
const linksDe = (n, id, token) => ({ link: `https://web/${n.id}/turno/${id}?t=${token}`, linkReservas: `https://web/${n.id}` });

function preparar(extra = {}) {
  const semilla = { [BASE]: negocio, 'usuarios/duenio': { negocioId: negocio.id }, 'usuarios/otro': { negocioId: 'otro-negocio' } };
  Object.entries(extra).forEach(([ruta, datos]) => (semilla[ruta.startsWith('envios/') ? ruta : `${BASE}/${ruta}`] = datos));
  inicial.servicios.forEach((s) => (semilla[`${BASE}/servicios/${s.id}`] = { activo: true, ...s, precio: 15000 }));
  inicial.equipo.forEach((p) => (semilla[`${BASE}/equipo/${p.id}`] = { activo: true, horario: inicial.horario, ...p }));
  const db = crearMemoria(semilla);
  const ops = crearOperaciones({ db, FieldValue, Timestamp, fallar, linksDe });
  const borrar = (de, cuales, quien = DUENIO) => ops.borrarRegistros({ negocioId: negocio.id, de, ...cuales }, quien);
  const quedan = (nombre) =>
    Object.keys(db.volcar())
      .filter((k) => k.startsWith(`${BASE}/${nombre}/`))
      .map((k) => k.slice(BASE.length + nombre.length + 2))
      .sort();
  return { db, ops, borrar, quedan };
}

const MENSAJES = {
  'mensajes/viejo': { estado: 'enviado', via: 'meta', idExterno: 'wamid.1', vence: hace(5), creado: hace(50) },
  'mensajes/vigente': { estado: 'enviado', via: 'meta', idExterno: 'wamid.2', vence: hace(-48), creado: hace(1) },
  'mensajes/fallo': { estado: 'fallido', via: 'meta', vence: hace(-48), creado: hace(1) },
  'mensajes/cancelado': { estado: 'cancelado', via: 'web', vence: hace(-48), creado: hace(1) },
  'mensajes/programado': { estado: 'pendiente', via: 'meta', vence: hace(-48), creado: hace(1) },
  'mensajes/saliendo': { estado: 'enviando', via: 'meta', vence: hace(5), creado: hace(50) },
  'mensajes/chat-viejo': { estado: 'enviado', via: 'web', idExterno: 'ABC', vence: null, enviadoEn: hace(30), creado: hace(30) },
  'mensajes/chat-de-hoy': { estado: 'enviado', via: 'web', vence: null, enviadoEn: hace(2), creado: hace(2) },
  'envios/wamid.1': { ruta: `${BASE}/mensajes/viejo` },
  'envios/wamid.2': { ruta: `${BASE}/mensajes/vigente` }
};

test('borrar es solo para el equipo del negocio y pide qué borrar', async () => {
  const { borrar, quedan } = preparar(MENSAJES);
  await assert.rejects(borrar('mensajes', { cuales: 'todos' }, null), { codigo: 'permission-denied' });
  await assert.rejects(borrar('mensajes', { cuales: 'todos' }, { uid: 'otro' }), { codigo: 'permission-denied' });
  for (const [de, cuales] of [['clientes', { cuales: 'todos' }], ['toString', { cuales: 'todos' }], ['mensajes', {}], ['mensajes', { cuales: 'toString' }], ['chats', { cuales: 'fallidos' }], ['mensajes', { ids: [] }], ['mensajes', { ids: 'viejo' }], ['mensajes', { ids: ['a/b/c'] }]]) {
    await assert.rejects(borrar(de, cuales), { codigo: 'invalid-argument' }, `${de} ${JSON.stringify(cuales)}`);
  }
  assert.equal(quedan('mensajes').length, 8);
});

test('los mensajes se borran de a uno, los que pasaron, los que no salieron o todos; los programados nunca', async () => {
  const uno = preparar(MENSAJES);
  assert.deepEqual(await uno.borrar('mensajes', { ids: ['fallo'] }), { borrados: 1 });
  assert.equal(uno.quedan('mensajes').includes('fallo'), false);
  await assert.rejects(uno.borrar('mensajes', { ids: ['programado'] }), { codigo: 'failed-precondition' });
  assert.deepEqual(await uno.borrar('mensajes', { ids: ['fallo'] }), { borrados: 0 }, 'borrarlo dos veces no falla');

  const pasados = preparar(MENSAJES);
  assert.equal((await pasados.borrar('mensajes', { cuales: 'pasados' })).borrados, 2);
  assert.deepEqual(pasados.quedan('mensajes'), ['cancelado', 'chat-de-hoy', 'fallo', 'programado', 'saliendo', 'vigente']);

  const fallidos = preparar(MENSAJES);
  assert.equal((await fallidos.borrar('mensajes', { cuales: 'fallidos' })).borrados, 2);
  assert.deepEqual(fallidos.quedan('mensajes'), ['chat-de-hoy', 'chat-viejo', 'programado', 'saliendo', 'viejo', 'vigente']);

  const todos = preparar(MENSAJES);
  assert.equal((await todos.borrar('mensajes', { cuales: 'todos' })).borrados, 6);
  assert.deepEqual(todos.quedan('mensajes'), ['programado', 'saliendo']);
  assert.equal(Object.keys(todos.db.volcar()).some((k) => k.startsWith('envios/')), false);
});

test('borra más de un lote', async () => {
  const muchos = Object.fromEntries(Array.from({ length: 450 }, (_, i) => [`mensajes/m${i}`, { estado: 'enviado', via: 'web', vence: hace(5), creado: hace(50) }]));
  const { borrar, quedan } = preparar(muchos);
  assert.equal((await borrar('mensajes', { cuales: 'pasados' })).borrados, 450);
  assert.deepEqual(quedan('mensajes'), []);
});

test('si Meta avisa "leído" de un mensaje que ya se borró, no pasa nada', async () => {
  const { db } = preparar({ 'envios/wamid.9': { ruta: `${BASE}/mensajes/borrado` } });
  const meta = crearMeta({ db, FieldValue, Timestamp, tokenDe: async () => 't', pedir: async () => assert.fail('no tenía que llamar a Meta') });
  for (const status of ['delivered', 'read', 'failed']) {
    await meta.recibir({ entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.9', status }] } }] }] }, async () => null);
  }
  assert.equal(db.volcar()[`${BASE}/mensajes/borrado`], undefined);
});

const CHATS = {
  'conversaciones/5493510000001': { telefono: '5493510000001', nombre: 'Ana', resumen: 'Quiere un corte', atiende: 'agente', ultimoEntrante: hace(2), ultimoTexto: 'hola', actualizado: hace(2) },
  'conversaciones/5493510000001/mensajes/a': { de: 'cliente', texto: 'hola', creado: hace(2) },
  'conversaciones/5493510000001/mensajes/b': { de: 'agente', texto: 'Hola Ana', creado: hace(2) },
  'conversaciones/5493510000002': { telefono: '5493510000002', nombre: 'Beto', atiende: 'persona', personaDesde: hace(100), sinLeer: 2, ultimoEntrante: hace(100), actualizado: hace(100) },
  'conversaciones/5493510000002/mensajes/a': { de: 'cliente', texto: 'hola', creado: hace(100) },
  'conversaciones/prueba-duenio': { telefono: 'prueba-duenio', prueba: true, actualizado: hace(100) },
  'conversaciones/5493510000003': { telefono: '5493510000003', atiende: 'persona', personaDesde: hace(1) }
};

test('los chats se borran con sus mensajes; solo queda lo que necesita el envío', async () => {
  const { db, borrar, quedan } = preparar(CHATS);
  assert.deepEqual(await borrar('chats', { cuales: 'pasados' }), { borrados: 1 });
  assert.equal(quedan('conversaciones').some((k) => k.startsWith('5493510000002')), false);
  assert.ok(quedan('conversaciones').includes('5493510000001/mensajes/a'));

  assert.equal((await borrar('chats', { cuales: 'todos' })).borrados, 1);
  assert.deepEqual(quedan('conversaciones'), ['5493510000001', '5493510000003', 'prueba-duenio']);
  // La ventana de 24 h de Meta sigue abierta, pero no queda nada de lo que hablaron y el panel ya no lo lista.
  assert.deepEqual(Object.keys(db.volcar()[`${BASE}/conversaciones/5493510000001`]).sort(), ['telefono', 'ultimoEntrante']);
  assert.equal(paraBorrar('chats', [db.volcar()[`${BASE}/conversaciones/5493510000001`]], 'todos').length, 0);
});

test('si lo está atendiendo el dueño, borrar el chat no mete al asistente en la charla', async () => {
  const atendido = { telefono: '5493510000001', nombre: 'Ana', atiende: 'persona', personaDesde: hace(1), ultimoEntrante: hace(30), actualizado: hace(1) };
  assert.deepEqual(restoDeCharla(atendido), { telefono: '5493510000001', atiende: 'persona', personaDesde: atendido.personaDesde });
  assert.equal(restoDeCharla({ ...atendido, personaDesde: hace(13) }), null);

  const { db, borrar } = preparar({ ...CHATS, 'conversaciones/5493510000001': atendido, 'ajustes/agente': { activo: true, claveCargada: true } });
  await borrar('chats', { ids: ['5493510000001'] });
  const agente = crearAgente({ db, FieldValue, Timestamp, reservas: null, modelo: async () => assert.fail('no tenía que contestar'), claveDe: async () => 'clave' });
  assert.equal((await agente.atender({ negocioId: negocio.id, telefono: '5493510000001', texto: '¿estás?' })).silencio, true);
  const charla = db.volcar()[`${BASE}/conversaciones/5493510000001`];
  assert.equal(charla.ultimoTexto, '¿estás?');
  assert.equal(charla.nombre, '', 'el chat empieza de cero');
});

test('lo que el cliente escribe mientras se borra no se pierde', async () => {
  const nuevo = Timestamp.fromMillis(Date.now() + 5000);
  const { borrar, quedan } = preparar({
    ...CHATS,
    'conversaciones/5493510000001': { ...CHATS['conversaciones/5493510000001'], actualizado: nuevo },
    'conversaciones/5493510000001/mensajes/c': { de: 'cliente', texto: 'una cosa más', creado: nuevo }
  });
  assert.deepEqual(await borrar('chats', { ids: ['5493510000001'] }), { borrados: 0 });
  assert.deepEqual(quedan('conversaciones').filter((k) => k.startsWith('5493510000001')), ['5493510000001', '5493510000001/mensajes/c']);
});

const cancelado = (extra = {}) => ({ estado: 'cancelado', fecha, hora: 660, duracion: 30, clienteId: '5493510000001', inicio: hace(-48), ...extra });

test('los cancelados se borran, salvo los que dejaron plata en la caja; los vigentes no se tocan', async () => {
  const TURNOS = {
    'turnos/pasado': cancelado({ inicio: hace(48) }),
    'turnos/futuro': cancelado(),
    'turnos/devuelto': cancelado({ adelanto: { estado: 'devuelto', medio: 'mercadopago', idPago: '1' }, sena: null }),
    'turnos/devolviendo': cancelado({ adelanto: { estado: 'devolviendo', medio: 'mercadopago', idPago: '2' }, sena: null }),
    'turnos/con-sena': cancelado({ inicio: hace(48), adelanto: { estado: 'pagado', medio: 'mercadopago', idPago: '3' }, sena: { monto: 4500, medio: 'mercadopago', online: true } }),
    'turnos/confirmado': cancelado({ estado: 'confirmado', inicio: hace(48) }),
    'turnos/completado': cancelado({ estado: 'completado', inicio: hace(48) })
  };
  const { borrar, quedan } = preparar(TURNOS);
  assert.deepEqual(await borrar('cancelados', { cuales: 'pasados' }), { borrados: 1 });
  for (const id of ['con-sena', 'devolviendo', 'confirmado', 'completado']) await assert.rejects(borrar('cancelados', { ids: [id] }), { codigo: 'failed-precondition' }, id);
  assert.deepEqual(await borrar('cancelados', { cuales: 'todos' }), { borrados: 2 });
  assert.deepEqual(quedan('turnos'), ['completado', 'con-sena', 'confirmado', 'devolviendo']);
});

test('un aviso repetido del pago no vuelve a crear un turno cancelado y borrado', async () => {
  const { db, borrar, quedan } = preparar();
  const conSena = { id: negocio.id, ...negocio, cobros: { conectado: true, modo: 'sena', tipo: 'porcentaje', valor: 30, devolver: true } };
  const reservas = crearReservas({ db, FieldValue, Timestamp, fallar, linksDe, cobros: { cobrar: async () => ({ link: 'https://mp', id: 'pref' }), devolver: async () => ({ id: 9 }) } });
  const { turnoId } = await reservas.crearTurno(conSena, { servicioId: 'corte', personaId: 'leo', fecha, hora: 660, cliente: { nombre: 'Juan', telefono: '3511234567' } });
  const pago = { id: '7001', monto: db.volcar()[`${BASE}/apartados/${turnoId}`].cobro.monto };
  assert.equal((await reservas.confirmarPago(conSena, turnoId, pago)).resultado, 'confirmado');
  const ref = db.doc(`${BASE}/turnos/${turnoId}`);
  await reservas.cancelarTurno(conSena, ref, (await ref.get()).data(), { staff: true });
  assert.equal((await borrar('cancelados', { ids: [turnoId] })).borrados, 1);
  assert.equal((await reservas.confirmarPago(conSena, turnoId, pago)).resultado, 'no-existe');
  assert.deepEqual(quedan('turnos'), []);
  assert.deepEqual(quedan('ocupados'), []);
});
