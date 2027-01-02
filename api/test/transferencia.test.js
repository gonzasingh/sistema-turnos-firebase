import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { claveOcupado } from '../../compartido/agenda.js';
import { crearAgente } from '../../compartido/agente.js';
import { cobroDe, falta, leerAlias, textoDelPago, transferenciasVigentes } from '../../compartido/cobros.js';
import { crearCofre } from '../../compartido/cofre.js';
import { ahoraEn, diaSemana, sumarDias } from '../../compartido/fechas.js';
import { crearMercadoPago } from '../../compartido/mercadopago.js';
import { textoDeNovedad } from '../../compartido/novedades.js';
import { crearOperaciones } from '../../compartido/operaciones.js';
import { crearReservas } from '../../compartido/reservas.js';
import { fallar } from '../protocolo.js';
import { FieldValue, Timestamp, crearMemoria } from './memoria.js';

const { inicial, logo, ...negocio } = JSON.parse(readFileSync(new URL('../../negocios/barberia-norte.json', import.meta.url), 'utf8'));
let fecha = sumarDias(ahoraEn(negocio.zonaHoraria).fecha, 2);
while (diaSemana(fecha) !== 3) fecha = sumarDias(fecha, 1);

const HORA = 3600000;
const ALIAS = 'negocio.prueba';
const DUENIO = { uid: 'duenio' };
const POR_ALIAS = { via: 'transferencia', modo: 'sena', tipo: 'porcentaje', valor: 30, devolver: true, alias: ALIAS, titular: 'Ana Prueba', espera: 120 };
const linksDe = (n, id, token) => ({ link: `https://web/${n.id}/turno/${id}?t=${token}`, linkReservas: `https://web/${n.id}` });

function preparar({ cobros = POR_ALIAS, plan, extra = {} } = {}) {
  const semilla = {
    [`negocios/${negocio.id}`]: { ...negocio, cobros, ...(plan ? { plan } : {}) },
    [`negocios/${negocio.id}/ajustes/agente`]: { activo: true, claveCargada: true },
    'usuarios/duenio': { negocioId: negocio.id, rol: 'dueño' },
    ...extra
  };
  inicial.servicios.forEach((s, i) => (semilla[`negocios/${negocio.id}/servicios/${s.id}`] = { activo: true, orden: i, ...s, precio: 15000 }));
  inicial.equipo.forEach((p, i) => (semilla[`negocios/${negocio.id}/equipo/${p.id}`] = { activo: true, orden: i, horario: inicial.horario, ...p }));
  const db = crearMemoria(semilla);
  const novedades = [];
  const notificar = async (_n, tipo, id, turno) => novedades.push({ tipo, id, texto: textoDeNovedad(tipo, turno) });
  // Sin Mercado Pago en el servidor: la transferencia no lo necesita.
  const reservas = crearReservas({ db, FieldValue, Timestamp, fallar, linksDe, notificar });
  const mercadoPago = crearMercadoPago({ db, FieldValue, fallar, cofre: crearCofre('una-clave-de-cifrado-bien-larga-para-probar'), reservas, direccion: () => 'https://web' });
  const ops = { ...crearOperaciones({ db, FieldValue, Timestamp, fallar, linksDe, notificar }), ...mercadoPago.operaciones };
  const leer = async (ruta) => (await db.doc(`negocios/${negocio.id}/${ruta}`).get()).data();
  const docs = (nombre) => Object.entries(db.volcar()).filter(([k]) => k.startsWith(`negocios/${negocio.id}/${nombre}/`) && k.split('/').length === 4).map(([, d]) => d);
  const enPanel = async () => transferenciasVigentes((await leer('ajustes/transferencias'))?.lista);
  const ocupado = (min) => leer(`ocupados/${claveOcupado('leo', fecha, min)}`);
  const vencer = async (id) => {
    const antes = Date.now() - 1000;
    const ap = await leer(`apartados/${id}`);
    await db.doc(`negocios/${negocio.id}/apartados/${id}`).update({ vence: Timestamp.fromMillis(antes) });
    for (const o of ap.ocupados) await db.doc(`negocios/${negocio.id}/ocupados/${o}`).update({ vence: antes });
  };
  return { db, ops, reservas, leer, docs, enPanel, ocupado, vencer, novedades };
}

const pedido = (extra = {}) => ({ negocioId: negocio.id, servicioId: 'corte', personaId: 'leo', fecha, hora: 660, cliente: { nombre: 'Juan Pérez', telefono: '3511234567' }, ...extra });
const ANA = { nombre: 'Ana', telefono: '3517654321' };
const de = (r) => ({ negocioId: negocio.id, turnoId: r.id, token: r.token });

test('la seña por transferencia no necesita Mercado Pago, pero sí un alias y el plan Pro', () => {
  const con = (cobros, plan) => ({ ...negocio, cobros: { ...POR_ALIAS, ...cobros }, ...(plan ? { plan } : {}) });
  assert.deepEqual(cobroDe(con(), { precio: 15000 }), { tipo: 'sena', monto: 4500, total: 15000, via: 'transferencia' });
  assert.equal(cobroDe(con({ alias: '' }), { precio: 15000 }), null);
  assert.equal(cobroDe(con({ alias: '', conectado: true }), { precio: 15000 }), null);
  assert.equal(cobroDe(con({}, 'basico'), { precio: 15000 }), null);
  assert.equal(leerAlias(' mi.alias-1 '), 'mi.alias-1');
  assert.equal(leerAlias('0000003 1000 1234 5678 901'), '0000003100012345678901');
  for (const malo of ['', 'corto', 'con espacios no', '123456789', 'demasiado.largo.para.ser.alias', 'ñandu.alias']) assert.equal(leerAlias(malo), null);
});

test('reserva, transfiere y recién cuando el negocio lo confirma se crea el turno y sale el mensaje', async () => {
  const { ops, leer, docs, enPanel, ocupado, novedades } = preparar();
  const r = await ops.reservar(pedido(), null);
  assert.equal(r.estado, 'esperando_pago');
  assert.deepEqual([r.pago.via, r.pago.alias, r.pago.titular, r.pago.monto, r.pago.link], ['transferencia', ALIAS, 'Ana Prueba', 4500, undefined]);
  assert.ok(Math.abs(r.pago.vence - Date.now() - 2 * HORA) < 5000);

  // Ni turno, ni cliente, ni mensaje: solo el horario guardado y la espera en el panel.
  assert.deepEqual([docs('turnos').length, docs('mensajes').length, docs('clientes').length], [0, 0, 0]);
  await assert.rejects(ops.reservar(pedido({ cliente: ANA }), null), /recién/);
  const [espera] = await enPanel();
  assert.deepEqual([espera.id, espera.monto, espera.cliente.nombre, espera.hora, espera.avisado], [r.id, 4500, 'Juan Pérez', 660, null]);
  assert.match(novedades[0].texto.titulo, /Juan Pérez reservó y tiene que transferir \$4\.500/);

  // El cliente avisa: el horario ya no se vence mientras el negocio lo mira.
  const avisado = await ops.avisarTransferencia(de(r), null);
  assert.deepEqual([avisado.estado, avisado.pago.avisado], ['esperando_pago', true]);
  assert.equal((await ocupado(660)).vence, (await enPanel())[0].inicio);
  assert.match(novedades[1].texto.titulo, /avisó que transfirió \$4\.500/);
  await ops.avisarTransferencia(de(r), null);
  assert.equal(novedades.length, 2);
  assert.equal(docs('mensajes').length, 0);
  await assert.rejects(ops.avisarTransferencia({ ...de(r), token: 'otro' }, null), /link/);
  await assert.rejects(ops.cancelarTurno(de(r), null), /Ya avisaste/);

  // Solo el negocio puede confirmarlo.
  await assert.rejects(ops.confirmarTransferencia(de(r), null), /acceso/);
  await assert.rejects(ops.confirmarTransferencia(de(r), { uid: 'otro' }), /acceso/);
  const ok = await ops.confirmarTransferencia({ negocioId: negocio.id, turnoId: r.id }, DUENIO);
  assert.equal(ok.estado, 'confirmado');
  const turno = await leer(`turnos/${r.id}`);
  assert.deepEqual({ ...turno.adelanto, pagadoEn: null }, { tipo: 'sena', monto: 4500, estado: 'pagado', medio: 'transferencia', pagadoEn: null });
  assert.deepEqual({ ...turno.sena, cuando: null }, { medio: 'transferencia', monto: 4500, cuando: null });
  assert.equal(turno.visto, true);
  assert.equal(falta(turno), 10500);
  assert.equal((await ocupado(660)).vence, undefined);
  assert.deepEqual(await enPanel(), []);
  const mensajes = docs('mensajes');
  assert.deepEqual(mensajes.map((m) => m.tipo).sort(), ['confirmacion', 'recordatorio2', 'recordatorio24']);
  assert.match(mensajes.find((m) => m.tipo === 'confirmacion').texto, /quedó confirmado[\s\S]*11:00[\s\S]*Seña pagada: \$4\.500/);
  assert.equal(novedades.length, 2);

  // Tocar dos veces no duplica nada, y el link del cliente muestra el turno.
  assert.equal((await ops.confirmarTransferencia({ negocioId: negocio.id, turnoId: r.id }, DUENIO)).estado, 'confirmado');
  assert.equal(docs('mensajes').length, 3);
  assert.equal((await ops.verTurno(de(r), null)).estado, 'confirmado');
  assert.equal((await ops.avisarTransferencia(de(r), null)).estado, 'confirmado');
});

test('si no llegó, el negocio libera el horario y no sale ninguna confirmación', async () => {
  const { ops, docs, enPanel, ocupado } = preparar();
  const r = await ops.reservar(pedido(), null);
  await ops.avisarTransferencia(de(r), null);
  await ops.cancelarTurno({ negocioId: negocio.id, turnoId: r.id }, DUENIO);
  assert.equal(await ocupado(660), undefined);
  assert.deepEqual(await enPanel(), []);
  assert.equal(docs('mensajes').length, 0);
  assert.equal((await ops.verTurno(de(r), null)).estado, 'cancelado');
  await assert.rejects(ops.confirmarTransferencia({ negocioId: negocio.id, turnoId: r.id }, DUENIO), /ya no está/);
});

test('si se venció el plazo sin avisar, sigue en el panel y se puede confirmar mientras el horario esté libre', async () => {
  const { ops, reservas, docs, enPanel, ocupado, vencer } = preparar();
  const r = await ops.reservar(pedido(), null);
  await vencer(r.id);
  assert.equal(await reservas.vencerApartados(), 1);
  assert.equal(await ocupado(660), undefined);
  assert.equal((await ops.verTurno(de(r), null)).estado, 'vencido');
  assert.equal((await enPanel())[0].id, r.id);
  await ops.confirmarTransferencia({ negocioId: negocio.id, turnoId: r.id }, DUENIO);
  assert.equal(docs('turnos').length, 1);
  assert.equal((await ocupado(660)).turnoId, r.id);
});

test('avisar tarde recupera el horario si sigue libre; si ya es de otro, el negocio se entera igual', async () => {
  const { ops, reservas, enPanel, ocupado, vencer, novedades } = preparar();
  const r = await ops.reservar(pedido(), null);
  await vencer(r.id);
  await reservas.vencerApartados();
  assert.equal((await ops.avisarTransferencia(de(r), null)).estado, 'esperando_pago');
  assert.equal((await ocupado(660)).turnoId, r.id);

  const otro = await ops.reservar(pedido({ hora: 720, cliente: { nombre: 'Luz', telefono: '3515550000' } }), null);
  await vencer(otro.id);
  await ops.reservar(pedido({ hora: 720, cliente: ANA }), null);
  const tarde = await ops.avisarTransferencia(de(otro), null);
  assert.equal(tarde.estado, 'sin_lugar');
  assert.equal((await enPanel()).find((x) => x.id === otro.id).sinLugar, true);
  assert.match(novedades.at(-1).texto.titulo, /Luz avisó que transfirió/);
  await assert.rejects(ops.confirmarTransferencia({ negocioId: negocio.id, turnoId: otro.id }, DUENIO), /otra persona/);
  await ops.cancelarTurno({ negocioId: negocio.id, turnoId: otro.id }, DUENIO);
  assert.equal((await enPanel()).some((x) => x.id === otro.id), false);
});

test('al elegir otro horario se suelta el anterior, pero no si es para otra persona o ya avisó', async () => {
  const { db, ops, leer, enPanel } = preparar();
  await db.doc(`negocios/${negocio.id}`).update({ 'reservas.maxActivosPorCliente': 3 });
  const estado = async (r) => (await leer(`apartados/${r.id}`)).estado;
  const primero = await ops.reservar(pedido(), null);
  const segundo = await ops.reservar(pedido({ hora: 720 }), null);
  assert.deepEqual([await estado(primero), await estado(segundo)], ['reemplazado', 'esperando']);
  await assert.rejects(ops.avisarTransferencia(de(primero), null), /ya no está guardada/);
  const hijo = await ops.reservar(pedido({ hora: 780, cliente: { nombre: 'Tomi Pérez', telefono: '3511234567' } }), null);
  assert.equal(await estado(segundo), 'esperando');
  await ops.avisarTransferencia(de(segundo), null);
  const tercero = await ops.reservar(pedido({ hora: 840 }), null);
  assert.equal(await estado(segundo), 'esperando');
  assert.deepEqual(new Set((await enPanel()).map((x) => x.id)), new Set([segundo.id, hijo.id, tercero.id]));
  // Los que esperan cuentan para el tope de turnos pendientes.
  await assert.rejects(ops.reservar(pedido({ hora: 900, cliente: { nombre: 'Otra hija', telefono: '3511234567' } }), null), /3 turnos pendientes/);
});

test('al cancelar un turno señado por transferencia la plata no se toca sola', async () => {
  const { ops, leer, docs } = preparar();
  const r = await ops.reservar(pedido(), null);
  await ops.confirmarTransferencia({ negocioId: negocio.id, turnoId: r.id }, DUENIO);
  const { devuelto } = await ops.cancelarTurno(de(r), null);
  assert.equal(devuelto, null);
  assert.equal((await leer(`turnos/${r.id}`)).sena.monto, 4500);
  assert.doesNotMatch(docs('mensajes').find((m) => m.tipo === 'cancelacion').texto, /Mercado Pago|devolvemos/);
  // El negocio la devuelve a mano y la saca de la caja.
  await ops.quitarCobro({ negocioId: negocio.id, turnoId: r.id }, DUENIO);
  const turno = await leer(`turnos/${r.id}`);
  assert.deepEqual([turno.sena, turno.adelanto], [null, null]);
});

test('el dueño prende la transferencia sin conectar Mercado Pago', async () => {
  const { db, ops } = preparar({ cobros: { modo: 'no' } });
  const guardar = (d) => ops.guardarCobros({ negocioId: negocio.id, via: 'transferencia', modo: 'sena', tipo: 'porcentaje', valor: 30, ...d }, DUENIO);
  await assert.rejects(guardar({ alias: 'mal' }), /Revisá el alias/);
  const { cobros } = await guardar({ alias: ' negocio.prueba ', titular: '  Ana   Prueba ', espera: 360 });
  assert.deepEqual([cobros.via, cobros.alias, cobros.titular, cobros.espera], ['transferencia', ALIAS, 'Ana Prueba', 360]);
  assert.equal((await ops.reservar(pedido(), null)).pago.alias, ALIAS);
  // Si corrige el alias, lo ven también los que están por transferir.
  const r = await ops.reservar(pedido({ hora: 720, cliente: ANA }), null);
  await guardar({ alias: 'otro.alias' });
  assert.equal((await ops.verTurno(de(r), null)).pago.alias, 'otro.alias');
  // Desconectar Mercado Pago no apaga la transferencia.
  await ops.desconectarMercadoPago({ negocioId: negocio.id }, DUENIO);
  assert.equal((await db.doc(`negocios/${negocio.id}`).get()).data().cobros.modo, 'sena');
});

test('confirmar con el turno ya empezado lo anota, pero no manda la confirmación', async () => {
  const { db, ops, docs } = preparar();
  const r = await ops.reservar(pedido(), null);
  await db.doc(`negocios/${negocio.id}/apartados/${r.id}`).update({ 'turno.inicio': Timestamp.fromMillis(Date.now() - 60000) });
  assert.equal((await ops.confirmarTransferencia({ negocioId: negocio.id, turnoId: r.id }, DUENIO)).estado, 'confirmado');
  assert.deepEqual([docs('turnos').length, docs('mensajes').length], [1, 0]);
});

test('el plazo nunca pasa de la hora del turno', async () => {
  const { ops, enPanel } = preparar({ cobros: { ...POR_ALIAS, espera: 1440 * 30 } });
  const r = await ops.reservar(pedido(), null);
  assert.equal(r.pago.vence, (await enPanel())[0].inicio);
});

const llamar = (name, args) => () => ({ role: 'model', parts: [{ functionCall: { name, args } }] });
const decirTexto = (text) => () => ({ role: 'model', parts: [{ text }] });
const resultado = (p) => p.contenidos.at(-1).parts[0].functionResponse.response;

function conAsistente(opciones) {
  const entorno = preparar(opciones);
  const pasos = [];
  const pedidos = [];
  const agente = crearAgente({
    db: entorno.db,
    FieldValue,
    Timestamp,
    reservas: entorno.reservas,
    modelo: async (p) => {
      pedidos.push({ sistema: p.sistema, herramientas: p.herramientas.map((h) => h.name) });
      return pasos.shift()(p);
    },
    claveDe: async () => 'clave'
  });
  const decir = (texto, otros = {}) => agente.atender({ negocioId: negocio.id, telefono: '5493511234567', nombre: 'Juan', texto, ...otros });
  return { ...entorno, pasos, pedidos, decir };
}

const RESERVAR = { servicio_id: 'corte', persona_id: 'leo', fecha, hora: '11:00', nombre: 'Juan Pérez' };

test('por el chat: pasa el alias aparte, no lo da por confirmado y avisa al negocio cuando transfirió', async () => {
  const { ops, docs, enPanel, novedades, pasos, pedidos, decir } = conAsistente();
  // El modelo insiste con lo que pasaba antes: dar el turno por hecho.
  pasos.push(
    llamar('reservar_turno', RESERVAR),
    (p) => {
      const r = resultado(p);
      assert.deepEqual([r.reservado, r.apartado, r.transferencia.sena, r.transferencia.alias, r.transferencia.a_nombre_de], [false, true, '$4.500', ALIAS, 'Ana Prueba']);
      return decirTexto('¡Listo, Juan! Quedó reservado para el miércoles a las 11:00 con Leo.')();
    },
    (p) => {
      assert.match(p.contenidos.at(-1).parts[0].text, /NO está reservado ni confirmado/);
      return decirTexto('Te guardo el miércoles a las 11:00 con Leo. Para confirmarlo transferí la seña de $4.500 y avisame.')();
    }
  );
  const primera = await decir('si si');
  assert.equal(primera.mensajes.length, 2);
  assert.match(primera.mensajes[0].texto, /transferí la seña de \$4\.500[\s\S]*https:\/\/web\/.+\/turno\/.+\?t=/);
  assert.doesNotMatch(primera.mensajes[0].texto, /reservado/);
  assert.equal(primera.mensajes[1].texto, ALIAS);
  assert.ok(pedidos[0].herramientas.includes('avisar_transferencia'));
  assert.match(pedidos[0].sistema, /seña de 30 % del precio por transferencia \(Corte \$4\.500.*al Alias negocio\.prueba, a nombre de Ana Prueba/);
  assert.deepEqual([docs('turnos').length, docs('mensajes').length], [0, 0]);

  pasos.push(
    (p) => {
      assert.match(p.sistema, /esperan que el negocio vea la transferencia:\n- \[id: .+Tiene que transferir \$4\.500\. El horario se le guarda hasta/);
      return llamar('avisar_transferencia', {})();
    },
    decirTexto('¡Genial! Tu turno ya está confirmado.'),
    decirTexto('¡Buenísimo, turno confirmado!')
  );
  const segunda = await decir('ya te transferi');
  // Insiste dos veces: sale el texto fijo y el asistente sigue a cargo de la charla.
  assert.equal(segunda.mensajes.length, 1);
  assert.match(segunda.mensajes[0].texto, /cuando vean la transferencia te llega por acá la confirmación/);
  assert.equal(segunda.ficha.atiende, 'agente');
  const [espera] = await enPanel();
  assert.ok(espera.avisado);
  assert.match(novedades.at(-1).texto.titulo, /Juan Pérez avisó que transfirió/);
  assert.equal(docs('mensajes').length, 0);

  await ops.confirmarTransferencia({ negocioId: negocio.id, turnoId: espera.id }, DUENIO);
  assert.ok(docs('mensajes').some((m) => m.tipo === 'confirmacion'));
});

test('por el chat: si se arrepiente antes de transferir, el horario se suelta', async () => {
  const { docs, enPanel, ocupado, pasos, decir } = conAsistente();
  pasos.push(llamar('reservar_turno', RESERVAR), decirTexto('Te guardo las 11:00. Transferí la seña de $4.500 y avisame.'));
  await decir('dale');
  const [{ id }] = await enPanel();
  pasos.push(llamar('cancelar_turno', { turno_id: id }), decirTexto('Listo, lo dejé libre.'));
  await decir('mejor no, dejalo');
  assert.equal(await ocupado(660), undefined);
  assert.deepEqual([docs('turnos').length, (await enPanel()).length], [0, 0]);
});

test('en la charla de prueba del panel la transferencia no aparta nada', async () => {
  const { enPanel, pasos, decir, docs } = conAsistente();
  const prueba = { prueba: true, telefono: 'prueba' };
  pasos.push(llamar('reservar_turno', RESERVAR), decirTexto('Te guardo las 11:00. Transferí la seña de $4.500.'));
  const r = await decir('dale', prueba);
  assert.equal(r.mensajes.at(-1).texto, ALIAS);
  pasos.push(llamar('avisar_transferencia', {}), (p) => {
    assert.equal(resultado(p).avisado, true);
    return decirTexto('Gracias, el negocio lo revisa.')();
  });
  await decir('ya transferí', prueba);
  assert.deepEqual([docs('apartados').length, (await enPanel()).length], [0, 0]);
});

test('sin transferencia configurada, el asistente no tiene la herramienta ni la regla', async () => {
  const { pasos, pedidos, decir } = conAsistente({ cobros: { modo: 'no' } });
  pasos.push(decirTexto('¡Hola! ¿En qué te ayudo?'));
  await decir('hola');
  assert.equal(pedidos[0].herramientas.includes('avisar_transferencia'), false);
  assert.doesNotMatch(pedidos[0].sistema, /transferencia/);
});

test('el texto de la reserva por pasos lleva el alias, el monto y hasta cuándo', () => {
  const ahora = Date.parse('2030-05-06T15:00:00Z');
  const texto = textoDelPago({ via: 'transferencia', tipo: 'sena', monto: 4500, alias: ALIAS, titular: 'Ana Prueba', vence: ahora + 2 * HORA, pagina: 'https://web/x' }, { fecha: '2030-05-08', hora: 660, zona: 'America/Argentina/Buenos_Aires', ahora });
  assert.match(texto, /a las 11:00 hasta hoy a las 14:00\. Para confirmarlo, transferí la seña de \$4\.500\.\n\nAlias: \*negocio\.prueba\*\nA nombre de Ana Prueba\n\n.*\nhttps:\/\/web\/x/);
  assert.doesNotMatch(texto, /Mercado Pago/);
});
