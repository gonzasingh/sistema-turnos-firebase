import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adjuntoDe, crearAgrupador, crearTurnos, crearVistasPrevias, resumenDe, telefonoDe, textoDe } from '../src/mensajes.js';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

test('lee textos, epígrafes y mensajes temporales', () => {
  assert.equal(textoDe({ conversation: 'hola' }), 'hola');
  assert.equal(textoDe({ extendedTextMessage: { text: 'hola' } }), 'hola');
  assert.equal(textoDe({ ephemeralMessage: { message: { imageMessage: { caption: '¿así?' } } } }), '¿así?');
  assert.equal(textoDe({ stickerMessage: {} }), '');
});

test('reconoce fotos y audios', () => {
  assert.equal(adjuntoDe({ imageMessage: { mimetype: 'image/jpeg' } }).tipo, 'imagen');
  assert.equal(adjuntoDe({ audioMessage: { mimetype: 'audio/ogg; codecs=opus' } }).mime, 'audio/ogg');
  assert.equal(adjuntoDe({ conversation: 'hola' }), null);
});

test('resume lo que mandó el dueño, y no cuenta reacciones ni borrados', () => {
  assert.equal(resumenDe({ conversation: 'ya te confirmo' }), 'ya te confirmo');
  assert.equal(resumenDe({ audioMessage: {} }), 'Mandó un audio');
  assert.equal(resumenDe({ ephemeralMessage: { message: { documentMessage: {} } } }), 'Mandó un archivo');
  assert.equal(resumenDe({ reactionMessage: { text: '👍' } }), '');
  assert.equal(resumenDe({ protocolMessage: { type: 0 } }), '');
});

test('sabe de qué cliente es el chat, también en lo que escribe el dueño', async () => {
  const buscar = async (lid) => (lid === '99@lid' ? '5493511234567:0@s.whatsapp.net' : null);
  const de = (clave) => telefonoDe(clave, '5493510000000', buscar);
  assert.equal(await de({ remoteJid: '5493511234567@s.whatsapp.net', fromMe: true }), '5493511234567');
  assert.equal(await de({ remoteJid: '99@lid', remoteJidAlt: '5493511234567@s.whatsapp.net' }), '5493511234567');
  assert.equal(await de({ remoteJid: '99@lid', remoteJidAlt: '5493510000000@s.whatsapp.net', fromMe: true }), '5493511234567');
  assert.equal(await de({ remoteJid: '98@lid', fromMe: true }), null);
  assert.equal(await de({ remoteJid: '120363@g.us', fromMe: true }), null, 'los grupos no cuentan');
});

test('junta los mensajes seguidos de una misma persona', async () => {
  const completos = [];
  const agrupador = crearAgrupador(20, (m) => completos.push(m));
  agrupador.sumar('1', { telefono: '1', texto: 'hola', adjunto: null });
  agrupador.sumar('1', { telefono: '1', texto: 'quería un turno', adjunto: null });
  agrupador.sumar('2', { telefono: '2', texto: 'buenas', adjunto: null });
  await pausa(60);
  assert.deepEqual(
    completos.map((m) => m.texto),
    ['hola\nquería un turno', 'buenas']
  );
  assert.deepEqual(completos[0].textos, ['hola', 'quería un turno']);
});

test('atiende de a uno y en orden, aunque uno falle', async () => {
  const enTurno = crearTurnos();
  const orden = [];
  const lento = enTurno('1', async () => {
    await pausa(20);
    orden.push('a');
  });
  const falla = enTurno('1', async () => {
    throw new Error('x');
  });
  const ultimo = enTurno('1', async () => orden.push('c'));
  await assert.rejects(falla);
  await Promise.all([lento, ultimo]);
  assert.deepEqual(orden, ['a', 'c']);
});

test('la vista previa del link al turno lleva el nombre y el logo del negocio', async () => {
  const pedidos = [];
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const pedir = async (url) => {
    pedidos.push(url);
    return { ok: true, headers: new Headers({ 'content-type': 'image/jpeg' }), arrayBuffer: async () => jpeg };
  };
  const vistaPrevia = crearVistasPrevias({ base: 'https://sa-turno.test', pedir });
  const negocio = { id: 'barberia-norte', nombre: 'Barbería Norte', logoSvg: '<svg/>', colores: { marca: '#C8A24A' } };
  const url = 'https://sa-turno.test/barberia-norte/turno/abc?t=xyz';
  const msj = { tipo: 'confirmacion', texto: `Listo.\n\nPara cambiarlo o cancelarlo:\n${url}`, boton: { url } };
  const vista = await vistaPrevia(negocio, msj);
  assert.equal(vista['matched-text'], url);
  assert.equal(vista.title, 'Barbería Norte');
  assert.deepEqual(vista.jpegThumbnail, jpeg);
  assert.match(pedidos[0], /^https:\/\/sa-turno\.test\/api\/logo\/barberia-norte\/mini\.jpg\?v=/);
  await vistaPrevia(negocio, msj);
  assert.equal(pedidos.length, 1, 'la miniatura se pide una sola vez');

  assert.equal(await vistaPrevia(negocio, { tipo: 'chat', texto: 'hola' }), undefined, 'sin botón, WhatsApp arma la de siempre');
  const sinLogo = await vistaPrevia({ id: 'x', nombre: 'X' }, msj);
  assert.equal(sinLogo.jpegThumbnail, undefined);
  assert.equal(sinLogo.title, 'X');
});
