import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { claveOcupado } from '../../compartido/agenda.js';
import { crearAgente } from '../../compartido/agente.js';
import { cobroDe, cobrosEntre, conRecargo, falta } from '../../compartido/cobros.js';
import { caja, ingresosEsperados, reporte } from '../../compartido/reportes.js';
import { crearCofre } from '../../compartido/cofre.js';
import { ahoraEn, diaSemana, sumarDias } from '../../compartido/fechas.js';
import { crearMercadoPago } from '../../compartido/mercadopago.js';
import { crearOperaciones } from '../../compartido/operaciones.js';
import { crearReservas } from '../../compartido/reservas.js';
import { fallar } from '../protocolo.js';
import { FieldValue, Timestamp, crearMemoria } from './memoria.js';

const { inicial, logo, ...negocio } = JSON.parse(readFileSync(new URL('../../negocios/barberia-norte.json', import.meta.url), 'utf8'));
let fecha = sumarDias(ahoraEn(negocio.zonaHoraria).fecha, 2);
while (diaSemana(fecha) !== 3) fecha = sumarDias(fecha, 1);

const cofre = crearCofre('una-clave-de-cifrado-bien-larga-para-probar');
const linksDe = (n, id, token) => ({ link: `https://web/${n.id}/turno/${id}?t=${token}`, linkReservas: `https://web/${n.id}` });
const TOKEN_MP = 'APP_USR-1234567890123456-123456-abcdefabcdefabcdefabcdefabcdef-99887766';

// Mercado Pago de mentira: guarda lo que se le pidió y contesta según la ruta.
function crearMP() {
  const pedidos = [];
  const pagos = new Map();
  const caido = new Set();
  const respuestas = {
    'GET /users/me': () => ({ id: 99887766, nickname: 'LAESQUINA' }),
    'POST /checkout/preferences': (cuerpo) => ({ id: `pref-${cuerpo.external_reference}`, init_point: `https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-${cuerpo.external_reference}` }),
    'POST /oauth/token': () => ({ access_token: TOKEN_MP, refresh_token: 'TG-renovar', expires_in: 15552000, user_id: 99887766 })
  };
  const pedir = async (url, { method = 'GET', body, headers } = {}) => {
    const ruta = new URL(url).pathname;
    const cuerpo = body ? JSON.parse(body) : null;
    pedidos.push({ metodo: method, ruta, cuerpo, headers });
    let datos;
    const pago = ruta.match(/^\/v1\/payments\/(\d+)$/);
    const devolucion = ruta.match(/^\/v1\/payments\/(\d+)\/refunds$/);
    if (pago && caido.has(pago[1])) return { ok: false, status: 500, json: async () => ({}) };
    if (pago && pagos.has(pago[1])) datos = pagos.get(pago[1]);
    else if (devolucion) datos = { id: 555, payment_id: Number(devolucion[1]), status: 'approved' };
    else datos = respuestas[`${method} ${ruta}`]?.(cuerpo);
    if (!datos) return { ok: false, status: 404, json: async () => ({ message: 'not found' }) };
    return { ok: true, status: 200, json: async () => datos };
  };
  return { pedidos, pagos, caido, pedir };
}

function preparar({ cobros = { conectado: true, modo: 'sena', tipo: 'porcentaje', valor: 30, devolver: true }, plan } = {}) {
  const semilla = {
    [`negocios/${negocio.id}`]: { ...negocio, cobros, ...(plan ? { plan } : {}) },
    [`negocios/${negocio.id}/privado/mercadopago`]: { token: cofre.cerrar(TOKEN_MP), renovar: null, vence: null },
    'usuarios/duenio': { negocioId: negocio.id, rol: 'dueño' }
  };
  inicial.servicios.forEach((s, i) => (semilla[`negocios/${negocio.id}/servicios/${s.id}`] = { activo: true, orden: i, ...s, precio: 22000 }));
  inicial.equipo.forEach((p, i) => (semilla[`negocios/${negocio.id}/equipo/${p.id}`] = { activo: true, orden: i, horario: inicial.horario, ...p }));
  const db = crearMemoria(semilla);
  const mp = crearMP();
  let mercadoPago;
  const confirmados = [];
  const enlace = { cobrar: (...a) => mercadoPago.cobrar(...a), devolver: (...a) => mercadoPago.devolver(...a), acreditar: (...a) => mercadoPago.acreditar(...a) };
  const reservas = crearReservas({ db, FieldValue, Timestamp, fallar, linksDe, cobros: enlace });
  mercadoPago = crearMercadoPago({
    db,
    FieldValue,
    fallar,
    cofre,
    reservas,
    direccion: () => 'https://sa-turno.test',
    clientId: '123',
    clientSecret: 'secreto',
    pedir: mp.pedir,
    alConfirmar: async (_n, id) => confirmados.push(id)
  });
  const ops = { ...crearOperaciones({ db, FieldValue, Timestamp, fallar, linksDe, cobros: enlace }), ...mercadoPago.operaciones };
  const leer = async (ruta) => (await db.doc(ruta).get()).data();
  const docs = (ruta) => Object.entries(db.volcar()).filter(([k]) => k.startsWith(ruta) && !k.slice(ruta.length).includes('/'));
  // Simula que el cliente pagó en Mercado Pago y llega el aviso.
  const pagar = async (turnoId, { id = '7001', status = 'approved', monto, neto } = {}) => {
    const ap = await leer(`negocios/${negocio.id}/apartados/${turnoId}`);
    mp.pagos.set(id, { id: Number(id), status, external_reference: turnoId, transaction_amount: monto ?? ap.cobro.monto, currency_id: 'ARS', ...(neto ? { transaction_details: { net_received_amount: neto } } : {}) });
    return mercadoPago.recibirAviso({ query: { negocio: negocio.id }, cuerpo: { type: 'payment', data: { id } } });
  };
  return { db, mp, ops, mercadoPago, reservas, leer, docs, pagar, confirmados };
}

const pedido = (extra = {}) => ({ negocioId: negocio.id, servicioId: 'corte', personaId: 'leo', fecha, hora: 660, cliente: { nombre: 'Juan Pérez', telefono: '3511234567' }, ...extra });

test('la seña sale del precio, con tope, y solo con Mercado Pago conectado y en el plan Pro', () => {
  const con = (cobros, plan) => ({ ...negocio, cobros: { conectado: true, ...cobros }, ...(plan ? { plan } : {}) });
  assert.deepEqual(cobroDe(con({ modo: 'sena', tipo: 'porcentaje', valor: 30 }), { precio: 22000 }), { tipo: 'sena', monto: 6600, total: 22000 });
  assert.deepEqual(cobroDe(con({ modo: 'sena', tipo: 'monto', valor: 5000 }), { precio: 3000 }), { tipo: 'sena', monto: 3000, total: 3000 });
  assert.deepEqual(cobroDe(con({ modo: 'sena', tipo: 'monto', valor: 5000 }), { precio: 0 }), { tipo: 'sena', monto: 5000, total: null });
  assert.deepEqual(cobroDe(con({ modo: 'total' }), { precio: 22000 }), { tipo: 'total', monto: 22000, total: 22000 });
  assert.equal(cobroDe(con({ modo: 'total' }), { precio: 0 }), null);
  assert.equal(cobroDe(con({ modo: 'no' }), { precio: 22000 }), null);
  assert.equal(cobroDe({ ...negocio, cobros: { modo: 'sena', valor: 30 } }, { precio: 22000 }), null);
  assert.equal(cobroDe(con({ modo: 'sena', valor: 30 }, 'basico'), { precio: 22000 }), null);
});

test('con seña el horario queda apartado y el turno se confirma cuando Mercado Pago avisa el pago', async () => {
  const { mp, ops, leer, docs, pagar, confirmados } = preparar();
  const r = await ops.reservar(pedido(), null);
  assert.equal(r.estado, 'esperando_pago');
  assert.equal(r.pago.monto, 6600);
  assert.equal(r.pago.tipo, 'sena');
  assert.match(r.pago.link, /mercadopago\.com\.ar\/checkout/);

  const preferencia = mp.pedidos.find((p) => p.ruta === '/checkout/preferences');
  assert.equal(preferencia.headers.Authorization, `Bearer ${TOKEN_MP}`);
  assert.equal(preferencia.cuerpo.items[0].unit_price, 6600);
  assert.equal(preferencia.cuerpo.external_reference, r.id);
  assert.equal(preferencia.cuerpo.notification_url, `https://sa-turno.test/api/mercadopago/aviso?negocio=${negocio.id}`);
  assert.match(preferencia.cuerpo.back_urls.success, new RegExp(`/${negocio.id}/turno/${r.id}\\?t=`));
  assert.deepEqual(preferencia.cuerpo.payment_methods.excluded_payment_types, [{ id: 'ticket' }, { id: 'atm' }]);

  // Todavía no hay turno ni mensaje, pero el horario no se le puede dar a otro.
  assert.equal(docs(`negocios/${negocio.id}/turnos/`).length, 0);
  assert.equal(docs(`negocios/${negocio.id}/mensajes/`).length, 0);
  assert.equal(typeof (await leer(`negocios/${negocio.id}/ocupados/${claveOcupado('leo', fecha, 660)}`)).vence, 'number');
  await assert.rejects(ops.reservar(pedido({ cliente: { nombre: 'Ana', telefono: '3517654321' } }), null), /recién/);

  const visto = await ops.verTurno({ negocioId: negocio.id, turnoId: r.id, token: r.token }, null);
  assert.equal(visto.estado, 'esperando_pago');
  assert.equal(visto.pago.link, r.pago.link);

  assert.equal(await pagar(r.id), 'confirmado');
  const turno = await leer(`negocios/${negocio.id}/turnos/${r.id}`);
  assert.equal(turno.estado, 'confirmado');
  assert.deepEqual({ ...turno.adelanto, pagadoEn: undefined }, { tipo: 'sena', monto: 6600, estado: 'pagado', medio: 'mercadopago', idPago: '7001', pagadoEn: undefined });
  // La seña entra a la caja como cualquier seña: el día que se pagó, por Mercado Pago, y Cobrar propone el resto.
  assert.deepEqual({ ...turno.sena, cuando: undefined }, { medio: 'mercadopago', monto: 6600, online: true, cuando: undefined });
  assert.equal(falta(turno), 15400);
  const [cobro] = cobrosEntre([turno], ahoraEn(negocio.zonaHoraria).fecha, fecha, negocio.zonaHoraria);
  assert.deepEqual([cobro.tipo, cobro.medio, cobro.monto, cobro.adelantado], ['sena', 'mercadopago', 6600, true]);
  await assert.rejects(ops.quitarCobro({ negocioId: negocio.id, turnoId: r.id, tipo: 'sena' }, { uid: 'duenio' }), /entró por Mercado Pago/);
  assert.equal((await leer(`negocios/${negocio.id}/ocupados/${claveOcupado('leo', fecha, 660)}`)).vence, undefined);
  assert.equal((await leer(`negocios/${negocio.id}/apartados/${r.id}`)).estado, 'pagado');
  assert.deepEqual(confirmados, [r.id]);
  const mensajes = () => docs(`negocios/${negocio.id}/mensajes/`).map(([, m]) => m);
  assert.deepEqual(mensajes().map((m) => m.tipo).sort(), ['confirmacion', 'recordatorio2', 'recordatorio24']);
  assert.match(mensajes().find((m) => m.tipo === 'confirmacion').texto, /Seña pagada: \$6\.600/);

  // El mismo aviso dos veces no duplica nada.
  assert.equal(await pagar(r.id), 'ya');
  assert.equal(mensajes().length, 3);
  const otraVez = await ops.verTurno({ negocioId: negocio.id, turnoId: r.id, token: r.token }, null);
  assert.equal(otraVez.estado, 'confirmado');
  assert.equal(otraVez.adelanto.monto, 6600);
});

test('si vuelve de Mercado Pago antes que el aviso, la página del turno lo confirma con el número de pago', async () => {
  const { mp, ops, leer } = preparar();
  const r = await ops.reservar(pedido(), null);
  mp.pagos.set('7100', { id: 7100, status: 'approved', external_reference: r.id, transaction_amount: 6600, currency_id: 'ARS' });
  const visto = await ops.verTurno({ negocioId: negocio.id, turnoId: r.id, token: r.token, pagoId: '7100' }, null);
  assert.equal(visto.estado, 'confirmado');
  assert.equal((await leer(`negocios/${negocio.id}/turnos/${r.id}`)).adelanto.idPago, '7100');
  await assert.rejects(ops.verTurno({ negocioId: negocio.id, turnoId: r.id, token: 'otro' }, null), /link/);
});

test('un pago rechazado o por menos plata no confirma el turno', async () => {
  const { ops, leer, pagar } = preparar();
  const r = await ops.reservar(pedido(), null);
  assert.equal(await pagar(r.id, { id: '7201', status: 'rejected' }), 'rejected');
  assert.equal(await pagar(r.id, { id: '7202', monto: 100 }), 'monto-distinto');
  assert.equal((await leer(`negocios/${negocio.id}/turnos/${r.id}`)), undefined);
  assert.equal((await leer(`negocios/${negocio.id}/apartados/${r.id}`)).estado, 'esperando');
});

test('si no paga a tiempo el horario se libera; si paga tarde y ya lo tomó otro, se le devuelve', async () => {
  const { db, mp, ops, leer, pagar, reservas } = preparar();
  const r = await ops.reservar(pedido(), null);
  // Pasan los minutos para pagar.
  const vencido = Date.now() - 1000;
  await db.doc(`negocios/${negocio.id}/apartados/${r.id}`).update({ vence: Timestamp.fromMillis(vencido) });
  for (const m of [660, 675]) await db.doc(`negocios/${negocio.id}/ocupados/${claveOcupado('leo', fecha, m)}`).update({ vence: vencido });

  // Otro cliente lo puede tomar aunque la limpieza todavía no pasó.
  const otro = await ops.reservar(pedido({ cliente: { nombre: 'Ana', telefono: '3517654321' } }), null);
  assert.equal(otro.estado, 'esperando_pago');
  assert.equal((await leer(`negocios/${negocio.id}/ocupados/${claveOcupado('leo', fecha, 660)}`)).turnoId, otro.id);

  assert.equal(await pagar(r.id, { id: '7301' }), 'sin-lugar');
  assert.ok(mp.pedidos.some((p) => p.metodo === 'POST' && p.ruta === '/v1/payments/7301/refunds'));
  assert.equal((await leer(`negocios/${negocio.id}/apartados/${r.id}`)).estado, 'sin-lugar');
  assert.equal((await leer(`negocios/${negocio.id}/turnos/${r.id}`)), undefined);
  const visto = await ops.verTurno({ negocioId: negocio.id, turnoId: r.id, token: r.token }, null);
  assert.equal(visto.estado, 'sin_lugar');

  // La limpieza suelta los apartados vencidos.
  await db.doc(`negocios/${negocio.id}/apartados/${otro.id}`).update({ vence: Timestamp.fromMillis(vencido) });
  assert.equal(await reservas.vencerApartados(), 1);
  assert.equal((await leer(`negocios/${negocio.id}/apartados/${otro.id}`)).estado, 'vencido');
  assert.equal((await leer(`negocios/${negocio.id}/ocupados/${claveOcupado('leo', fecha, 660)}`)), undefined);
});

test('si ya no lo quería o pagó dos veces, se le devuelve el pago', async () => {
  const { mp, ops, leer, pagar, docs } = preparar();
  const devoluciones = () => mp.pedidos.filter((p) => p.ruta.endsWith('/refunds')).map((p) => p.ruta);
  const r = await ops.reservar(pedido(), null);
  await ops.cancelarTurno({ negocioId: negocio.id, turnoId: r.id, token: r.token }, null);
  assert.equal((await ops.verTurno({ negocioId: negocio.id, turnoId: r.id, token: r.token }, null)).estado, 'cancelado');
  assert.equal(await pagar(r.id, { id: '7401' }), 'devolver');
  assert.equal(await leer(`negocios/${negocio.id}/turnos/${r.id}`), undefined);

  const otro = await ops.reservar(pedido({ hora: 720 }), null);
  await pagar(otro.id, { id: '7402' });
  assert.equal(await pagar(otro.id, { id: '7403' }), 'devolver');
  assert.deepEqual(devoluciones(), ['/v1/payments/7401/refunds', '/v1/payments/7403/refunds']);
  assert.equal((await leer(`negocios/${negocio.id}/turnos/${otro.id}`)).adelanto.idPago, '7402');
  assert.equal(docs(`negocios/${negocio.id}/turnos/`).length, 1);
});

test('si vuelve a reservar sin pagar, el horario que tenía apartado se suelta', async () => {
  const { ops, leer } = preparar();
  const primero = await ops.reservar(pedido(), null);
  const segundo = await ops.reservar(pedido({ hora: 720 }), null);
  assert.equal((await leer(`negocios/${negocio.id}/apartados/${primero.id}`)).estado, 'reemplazado');
  assert.equal((await leer(`negocios/${negocio.id}/ocupados/${claveOcupado('leo', fecha, 660)}`)), undefined);
  assert.equal((await leer(`negocios/${negocio.id}/ocupados/${claveOcupado('leo', fecha, 720)}`)).turnoId, segundo.id);
  // Y puede volver al mismo horario de antes.
  const tercero = await ops.reservar(pedido({ hora: 720 }), null);
  assert.equal((await leer(`negocios/${negocio.id}/ocupados/${claveOcupado('leo', fecha, 720)}`)).turnoId, tercero.id);
});

test('el cliente que cancela a tiempo recupera la seña; el dueño elige si la devuelve', async () => {
  const { mp, ops, leer, pagar, docs } = preparar();
  const r = await ops.reservar(pedido(), null);
  await pagar(r.id);
  const cancelado = await ops.cancelarTurno({ negocioId: negocio.id, turnoId: r.id, token: r.token }, null);
  assert.equal(cancelado.devuelto, true);
  assert.ok(mp.pedidos.some((p) => p.ruta === '/v1/payments/7001/refunds' && p.headers['X-Idempotency-Key'] === 'devolucion-7001'));
  const turno = await leer(`negocios/${negocio.id}/turnos/${r.id}`);
  assert.equal(turno.estado, 'cancelado');
  assert.equal(turno.adelanto.estado, 'devuelto');
  assert.equal(turno.sena, null);
  const aviso = docs(`negocios/${negocio.id}/mensajes/`).map(([, m]) => m).find((m) => m.tipo === 'cancelacion');
  assert.match(aviso.texto, /Te devolvemos la seña \(\$6\.600\)/);

  const otro = await ops.reservar(pedido({ hora: 720 }), null);
  await pagar(otro.id, { id: '7002' });
  const r2 = await ops.cancelarTurno({ negocioId: negocio.id, turnoId: otro.id, devolver: false }, { uid: 'duenio' });
  assert.equal(r2.devuelto, null);
  const quedo = await leer(`negocios/${negocio.id}/turnos/${otro.id}`);
  assert.equal(quedo.adelanto.estado, 'pagado');
  assert.equal(quedo.sena.monto, 6600);
});

test('con "no se devuelve" el cliente que cancela no recupera la seña', async () => {
  const { mp, ops, pagar, leer } = preparar({ cobros: { conectado: true, modo: 'total', tipo: 'porcentaje', valor: 30, devolver: false } });
  const r = await ops.reservar(pedido(), null);
  assert.equal(r.pago.tipo, 'total');
  assert.equal(r.pago.monto, 22000);
  await pagar(r.id);
  const cancelado = await ops.cancelarTurno({ negocioId: negocio.id, turnoId: r.id, token: r.token }, null);
  assert.equal(cancelado.devuelto, null);
  assert.ok(!mp.pedidos.some((p) => p.ruta.endsWith('/refunds')));
  const turno = await leer(`negocios/${negocio.id}/turnos/${r.id}`);
  assert.equal(turno.adelanto.estado, 'pagado');
  assert.equal(turno.pago.monto, 22000);
  assert.equal(falta(turno), 0);
});

test('el turno que carga el negocio no pide seña, y sin Mercado Pago el cliente no puede saltearla', async () => {
  const { ops, leer } = preparar();
  const r = await ops.reservar(pedido(), { uid: 'duenio' });
  assert.equal(r.pago, undefined);
  assert.equal((await leer(`negocios/${negocio.id}/turnos/${r.id}`)).estado, 'confirmado');

  const db = crearMemoria({ [`negocios/${negocio.id}`]: { ...negocio, cobros: { conectado: true, modo: 'sena', tipo: 'porcentaje', valor: 30 } } });
  inicial.servicios.forEach((s) => db.doc(`negocios/${negocio.id}/servicios/${s.id}`).set({ activo: true, ...s, precio: 22000 }));
  inicial.equipo.forEach((p) => db.doc(`negocios/${negocio.id}/equipo/${p.id}`).set({ activo: true, horario: inicial.horario, ...p }));
  const sinCobros = crearOperaciones({ db, FieldValue, Timestamp, fallar, linksDe });
  await assert.rejects(sinCobros.reservar(pedido(), null), /seña/);
});

test('el dueño conecta Mercado Pago con su cuenta o con el token, y elige la seña', async () => {
  const { ops, mercadoPago, leer, mp } = preparar({ cobros: { modo: 'no' } });
  const quien = { uid: 'duenio' };
  await assert.rejects(ops.guardarCobros({ negocioId: negocio.id, modo: 'sena', tipo: 'porcentaje', valor: 30 }, quien), /conectá/);

  const { url } = await ops.conectarMercadoPago({ negocioId: negocio.id }, quien);
  const link = new URL(url);
  assert.equal(link.origin, 'https://auth.mercadopago.com');
  assert.equal(link.searchParams.get('redirect_uri'), 'https://sa-turno.test/api/mercadopago/vuelta');
  const destino = await mercadoPago.alVolver({ code: 'TG-codigo', state: link.searchParams.get('state') });
  assert.equal(destino, `https://sa-turno.test/${negocio.id}/panel/negocio?ver=senas&mp=ok`);
  assert.equal(mp.pedidos.find((p) => p.ruta === '/oauth/token').cuerpo.grant_type, 'authorization_code');
  assert.equal((await leer(`negocios/${negocio.id}`)).cobros.conectado, true);
  assert.equal((await leer(`negocios/${negocio.id}/ajustes/cobros`)).cuenta, 'LAESQUINA');
  assert.equal(cofre.abrir((await leer(`negocios/${negocio.id}/privado/mercadopago`)).renovar), 'TG-renovar');
  // Un estado cambiado no conecta nada.
  assert.equal(await mercadoPago.alVolver({ code: 'x', state: 'cualquiera' }), 'https://sa-turno.test/');

  await assert.rejects(ops.guardarCobros({ negocioId: negocio.id, modo: 'sena', tipo: 'porcentaje', valor: 2 }, quien), /5 al 100/);
  const { cobros } = await ops.guardarCobros({ negocioId: negocio.id, modo: 'sena', tipo: 'monto', valor: 5000, devolver: false }, quien);
  assert.deepEqual(cobros, { via: 'mercadopago', modo: 'sena', tipo: 'monto', valor: 5000, devolver: false, alias: '', titular: '', espera: 120, recargo: false, conectado: true });

  await assert.rejects(ops.guardarTokenMercadoPago({ negocioId: negocio.id, token: 'TEST-123' }, quien), /prueba/);
  assert.deepEqual(await ops.guardarTokenMercadoPago({ negocioId: negocio.id, token: TOKEN_MP }, quien), { cuenta: 'LAESQUINA' });
  await assert.rejects(ops.conectarMercadoPago({ negocioId: negocio.id }, { uid: 'otro' }), /acceso/);

  await ops.desconectarMercadoPago({ negocioId: negocio.id }, quien);
  assert.equal((await leer(`negocios/${negocio.id}`)).cobros.conectado, false);
  assert.equal(await leer(`negocios/${negocio.id}/privado/mercadopago`), undefined);
});

test('el plan básico no puede prender la seña', async () => {
  const { ops } = preparar({ plan: 'basico' });
  await assert.rejects(ops.conectarMercadoPago({ negocioId: negocio.id }, { uid: 'duenio' }), /plan Pro/);
  const r = await ops.reservar(pedido(), null);
  assert.equal(r.pago, undefined);
  assert.equal(r.estado, 'confirmado');
});

test('el asistente de WhatsApp aparta el horario y manda el link de pago', async () => {
  const { db, reservas, leer, docs } = preparar();
  await db.doc(`negocios/${negocio.id}/ajustes/agente`).set({ activo: true, claveCargada: true });
  const pasos = [
    () => ({ role: 'model', parts: [{ functionCall: { name: 'reservar_turno', args: { servicio_id: 'corte', persona_id: 'leo', fecha, hora: '11:00', nombre: 'Juan Pérez' } } }] }),
    (p) => {
      const r = p.contenidos.at(-1).parts[0].functionResponse.response;
      assert.equal(r.reservado, false);
      assert.equal(r.apartado, true);
      assert.equal(r.pago.sena, '$6.600');
      assert.match(p.sistema, /seña de 30 % del precio con Mercado Pago \(Corte \$6\.600/);
      // El modelo se olvida del link: igual tiene que llegar.
      return { role: 'model', parts: [{ text: 'Te guardo el miércoles a las 11:00. Para confirmarlo pagá la seña de $6.600 con el link.' }] };
    }
  ];
  const agente = crearAgente({ db, FieldValue, Timestamp, reservas, modelo: async (pedido) => pasos.shift()(pedido), claveDe: async () => 'clave' });
  const r = await agente.atender({ negocioId: negocio.id, telefono: '5493511234567', nombre: 'Juan', texto: 'dale, el miércoles 11' });
  assert.match(r.mensajes[0].texto, /pagá la seña de \$6\.600/);
  assert.match(r.mensajes[0].texto, /https:\/\/www\.mercadopago\.com\.ar\/checkout/);
  const [[id, ap]] = docs(`negocios/${negocio.id}/apartados/`);
  assert.equal(ap.estado, 'esperando');
  assert.equal(ap.turno.origen, 'whatsapp');
  assert.equal(await leer(`negocios/${negocio.id}/turnos/${id.split('/').pop()}`), undefined);
});

test('los ingresos cuentan lo que llegó a la cuenta, pero el cliente debe solo lo que le falta pagar', async () => {
  const { ops, leer, pagar } = preparar();
  const r = await ops.reservar(pedido(), null);
  await pagar(r.id, { neto: 5994.4 });
  const turno = { id: r.id, ...(await leer(`negocios/${negocio.id}/turnos/${r.id}`)) };
  assert.deepEqual([turno.sena.monto, turno.sena.neto], [6600, 5994]);
  assert.equal(falta(turno), 15400);
  const zona = negocio.zonaHoraria;
  const hoy = ahoraEn(zona).fecha;
  const cobros = cobrosEntre([turno], hoy, fecha, zona);
  const c = caja({ turnos: [turno], cobros, movimientos: [{ tipo: 'ingreso', monto: 1000, medio: 'efectivo' }] });
  assert.equal(c.ingresos, 6994);
  assert.equal(c.medios.find((m) => m.id === 'mercadopago').ingresos, 5994);
  assert.equal(ingresosEsperados([turno], hoy, fecha, zona), 5994 + 15400);
  assert.equal(reporte([turno], { equipo: [], bloqueos: [], desde: hoy, hasta: fecha, zona }).ingresos, 5994);
  // El cliente sigue viendo lo que pagó, y no lo que le llegó al negocio.
  const suyo = await ops.verTurno({ negocioId: negocio.id, turnoId: r.id, token: r.token }, null);
  assert.equal(suyo.adelanto.monto, 6600);
  assert.doesNotMatch(JSON.stringify(suyo), /5994|neto/);
});

test('a los pagos anteriores se les completa el neto una sola vez', async () => {
  const { db, mp, ops, leer, pagar } = preparar();
  const ruta = (r) => `negocios/${negocio.id}/turnos/${r.id}`;
  const uno = await ops.reservar(pedido(), null);
  await pagar(uno.id, { id: '7001' });
  const dos = await ops.reservar(pedido({ hora: 720, cliente: { nombre: 'Ana', telefono: '3517654321' } }), null);
  await pagar(dos.id, { id: '7002' });
  const devuelto = await ops.reservar(pedido({ hora: 780, cliente: { nombre: 'Luz', telefono: '3515550000' } }), null);
  await pagar(devuelto.id, { id: '7003' });
  await db.doc(ruta(devuelto)).update({ sena: null, 'adelanto.estado': 'devuelto' });
  assert.equal((await leer(ruta(uno))).sena.neto, undefined);

  const completar = (quien = { uid: 'duenio' }) => ops.completarNetos({ negocioId: negocio.id }, quien);
  await assert.rejects(completar(null), /acceso/);
  for (const id of ['7001', '7002', '7003']) mp.pagos.get(id).transaction_details = { net_received_amount: 5994 };
  // Si Mercado Pago no contesta, no se da por hecho: lo completa la próxima vez.
  mp.caido.add('7002');
  await assert.rejects(completar());
  mp.caido.clear();
  assert.deepEqual(await completar(), { completados: 1 });
  const netos = await Promise.all([uno, dos, devuelto].map(async (r) => (await leer(ruta(r))).sena?.neto ?? null));
  assert.deepEqual(netos, [5994, 5994, null]);
  const antes = mp.pedidos.length;
  assert.deepEqual(await completar(), { completados: 0 });
  assert.equal(mp.pedidos.length, antes);

  // Y el negocio lo puede corregir si le llegó otro monto.
  const corregir = (neto, r = uno, quien = { uid: 'duenio' }) => ops.corregirNeto({ negocioId: negocio.id, turnoId: r.id, tipo: 'sena', neto }, quien);
  await corregir(5900);
  const turno = await leer(ruta(uno));
  assert.deepEqual([turno.sena.neto, turno.sena.monto, turno.sena.online], [5900, 6600, true]);
  for (const malo of [0, 7000, '5900']) await assert.rejects(corregir(malo), /Escribí un monto/);
  await assert.rejects(corregir(5900, devuelto), /no entró por Mercado Pago/);
  await assert.rejects(corregir(5900, uno, { uid: 'otro' }), /acceso/);
});

test('con el aumento prendido todos los precios suben un 10 %, y solo mientras cobra con Mercado Pago', async () => {
  const servicio = { id: 'x', precio: 15000, opciones: [{ id: 'a', nombre: 'Axilas', precio: 7000 }, { id: 'b', nombre: 'Bozo', precio: null }] };
  const con = (cobros, plan) => ({ ...negocio, cobros: { conectado: true, recargo: true, ...cobros }, ...(plan ? { plan } : {}) });
  const subido = conRecargo(con(), servicio);
  assert.deepEqual([subido.precio, ...subido.opciones.map((o) => o.precio)], [16500, 7700, null]);
  assert.equal(servicio.opciones[0].precio, 7000);
  for (const n of [con({ recargo: false }), con({ conectado: false }), con({ via: 'transferencia', alias: 'negocio.prueba' }), con({}, 'basico')]) assert.equal(conRecargo(n, servicio), servicio);

  const { db, ops, leer } = preparar();
  const guardar = (d) => ops.guardarCobros({ negocioId: negocio.id, modo: 'sena', tipo: 'porcentaje', valor: 30, ...d }, { uid: 'duenio' });
  const antes = await ops.reservar(pedido(), null);
  assert.equal((await guardar({ recargo: true })).cobros.recargo, true);
  const r = await ops.reservar(pedido({ hora: 720, cliente: { nombre: 'Ana', telefono: '3517654321' } }), null);
  assert.deepEqual([r.pago.total, r.pago.monto], [24200, 7260]);
  // Lo ya reservado y el precio cargado en el panel no cambian.
  assert.equal((await leer(`negocios/${negocio.id}/apartados/${antes.id}`)).turno.precio, 22000);
  assert.equal((await leer(`negocios/${negocio.id}/servicios/corte`)).precio, 22000);
  // Un guardado de una página vieja, que no manda el campo, no lo apaga. Desconectar la cuenta, sí.
  assert.equal((await guardar({})).cobros.recargo, true);
  await ops.desconectarMercadoPago({ negocioId: negocio.id }, { uid: 'duenio' });
  assert.equal((await db.doc(`negocios/${negocio.id}`).get()).data().cobros.recargo, false);
});
