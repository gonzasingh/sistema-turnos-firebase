import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { versionDe } from '../../compartido/logo.js';
import { armarMensaje, textoDeBoton } from '../../compartido/mensajes.js';
import { imagenDe } from '../imagenes.js';
import { crearVistas, ROBOTS } from '../vistas.js';
import { crearMemoria } from './memoria.js';

const { inicial, logo, ...ficha } = JSON.parse(readFileSync(new URL('../../negocios/barberia-norte.json', import.meta.url), 'utf8'));
const negocio = { ...ficha, logoSvg: readFileSync(new URL(`../../negocios/logos/${logo}`, import.meta.url), 'utf8') };
const turno = { cliente: { nombre: 'Gonzalo Pérez' }, fecha: '2027-03-18', hora: 21 * 60, servicioNombre: 'Corte y barba', personaNombre: 'Gabi' };
const links = { link: 'https://web/barberia-norte/turno/abc?t=xyz', linkReservas: 'https://web/barberia-norte', linkMapa: 'https://web/barberia-norte/mapa' };

test('la confirmación lleva la dirección con el link al mapa y el link al turno al final', () => {
  const { texto, boton } = armarMensaje('confirmacion', { negocio, turno, ...links, hoy: '2027-03-15' });
  assert.match(texto, /📍 San Martín 620\nhttps:\/\/web\/barberia-norte\/mapa\n\nPara cambiarlo o cancelarlo:\nhttps:\/\/web\/barberia-norte\/turno\/abc\?t=xyz$/);
  assert.equal(boton.url, links.link);
  assert.equal(boton.texto, 'Barbería Norte');
  assert.match(boton.cuerpo, /Para cambiarlo o cancelarlo:$/);
  assert.ok(!boton.cuerpo.includes(links.link));
  assert.ok(boton.cuerpo.includes(links.linkMapa), 'el mapa queda en el texto');
});

test('sin dirección no hay mapa; la cancelación lleva al link de reservas', () => {
  const sinDireccion = { ...negocio, direccion: '' };
  assert.ok(!armarMensaje('recordatorio24', { negocio: sinDireccion, turno, ...links }).texto.includes('📍'));
  const { texto, boton } = armarMensaje('cancelacion', { negocio, turno, ...links });
  assert.match(texto, /Cuando quieras sacar otro: https:\/\/web\/barberia-norte$/);
  assert.equal(boton.url, links.linkReservas);
});

test('sin link el cliente responde por el chat y no hay botón', () => {
  const { texto, boton } = armarMensaje('confirmacion', { negocio, turno, link: null, linkReservas: null, linkMapa: null });
  assert.match(texto, /escribí \*cancelar\*\.$/);
  assert.equal(boton, null);
});

test('el texto propio usa el botón solo si el link va al final', () => {
  const conLinkAlFinal = { ...negocio, avisos: { textos: { confirmacion: 'Hola {nombre}, te esperamos el {fecha}. Cambialo acá: {link}' } } };
  const a = armarMensaje('confirmacion', { negocio: conLinkAlFinal, turno, ...links, hoy: '2027-03-15' });
  assert.equal(a.boton.cuerpo, 'Hola Gonzalo, te esperamos el jueves 18 de marzo. Cambialo acá:');
  assert.ok(a.texto.endsWith(links.link));
  const conLinkEnElMedio = { ...negocio, avisos: { textos: { confirmacion: 'Entrá a {link} si no podés venir' } } };
  assert.equal(armarMensaje('confirmacion', { negocio: conLinkEnElMedio, turno, ...links }).boton, null);
});

test('el botón lleva el nombre del negocio hasta 20 letras, cortado en una palabra entera', () => {
  assert.equal(textoDeBoton('Barbería Norte'), 'Barbería Norte');
  assert.equal(textoDeBoton('LA ESQUINA Barbershop'), 'LA ESQUINA');
  assert.equal(textoDeBoton('Centro de Estética y Spa Luna'), 'Centro de Estética');
  assert.equal(textoDeBoton('Supercalifragilísticoespialidoso'), 'Ver mi turno');
  assert.ok(textoDeBoton('Peluquería de Barrio Las Rosas').length <= 20);
});

test('la imagen del logo: cuadrada para la vista previa y ancha para el encabezado', async () => {
  const cuadrado = await sharp(await imagenDe(negocio, 'cuadrado')).metadata();
  assert.deepEqual([cuadrado.format, cuadrado.width, cuadrado.height], ['jpeg', 400, 400]);
  const banner = await sharp(await imagenDe(negocio, 'banner')).metadata();
  assert.deepEqual([banner.width, banner.height], [800, 418]);
  const subido = { id: 'subido', nombre: 'Subido', colores: { marca: '#1f8a5b', tema: 'claro' } };
  const webp = await sharp({ create: { width: 120, height: 80, channels: 4, background: '#ff0000' } }).webp().toBuffer();
  subido.logo = `data:image/webp;base64,${webp.toString('base64')}`;
  assert.equal((await sharp(await imagenDe(subido, 'mini')).metadata()).width, 192);
  assert.equal(await imagenDe({ ...subido, logo: '' }, 'cuadrado'), null);
});

test('la vista previa de cada negocio: su nombre y su logo, y el mapa redirige a Google Maps', async () => {
  const db = crearMemoria({ [`negocios/${negocio.id}`]: { ...negocio, nombre: 'Barbería "Norte" & Cía' } });
  const vistas = crearVistas({ db, direccion: () => 'https://sa-turno.test' });
  const html = await vistas.vista(negocio.id, 'turno', '/barberia-norte/turno/abc?t=xyz');
  assert.match(html, /<meta property="og:title" content="Tu turno en Barbería &quot;Norte&quot; &amp; Cía">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/sa-turno\.test\/api\/logo\/barberia-norte\/cuadrado\.jpg\?v=[0-9a-f]{10}">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/sa-turno\.test\/barberia-norte\/turno\/abc\?t=xyz">/);
  assert.match(html, /noindex/);
  assert.match(await vistas.vista('no-existe', 'negocio', '/no-existe'), /Sa-Turno: turnos online/);
  assert.deepEqual(await vistas.mapa(negocio.id), { ir: 'https://www.google.com/maps/search/?api=1&query=San%20Mart%C3%ADn%20620' });
  assert.equal(await vistas.mapa('no-existe'), null);

  const r = await vistas.logo(negocio.id, 'banner.jpg', versionDe({ ...negocio, nombre: 'otro' }));
  assert.equal(r.estado, 200);
  assert.match(r.cache, /immutable/);
  assert.doesNotMatch((await vistas.logo(negocio.id, 'banner.jpg', 'vieja')).cache, /immutable/);
  assert.equal((await vistas.logo(negocio.id, 'otra.png')).estado, 404);
});

test('en Android el mapa abre la app de Google Maps con la dirección; en una WebView o un iPhone, la web', async () => {
  const db = crearMemoria({ [`negocios/${negocio.id}`]: { ...negocio, direccion: 'F6W6+88J San Fernando del Valle de Catamarca' }, 'negocios/sin-lugar': { nombre: 'Sin lugar' } });
  const vistas = crearVistas({ db, direccion: () => 'https://sa-turno.test' });
  const chrome = 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
  const { html } = await vistas.mapa(negocio.id, chrome);
  const app = 'intent://www.google.com/maps/search/?api=1&amp;query=F6W6%2B88J%20San%20Fernando%20del%20Valle%20de%20Catamarca#Intent;scheme=https;package=com.google.android.apps.maps;S.browser_fallback_url=https%3A%2F%2Fwww.google.com%2Fmaps%2Fsearch%2F%3Fapi%3D1%26query%3DF6W6%252B88J%2520San%2520Fernando%2520del%2520Valle%2520de%2520Catamarca;end';
  assert.ok(html.includes(`<a class="app" href="${app}">Abrir en Google Maps</a>`));
  assert.ok(html.includes(`location.replace("${app.replace('&amp;', '&')}")`));
  assert.match(html, /<a class="web" href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=F6W6%2B88J/);
  assert.match(html, /<img src="https:\/\/sa-turno\.test\/api\/logo\/barberia-norte\/mini\.jpg\?v=/);
  assert.match(html, /<p>F6W6\+88J San Fernando del Valle de Catamarca<\/p>/);

  const webview = chrome.replace('; K)', '; K; wv)');
  assert.match((await vistas.mapa(negocio.id, webview)).ir, /^https:\/\/www\.google\.com\/maps\/search\//);
  assert.match((await vistas.mapa(negocio.id, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148')).ir, /^https:\/\/www\.google\.com\/maps\//);
  assert.deepEqual(await vistas.mapa('sin-lugar', chrome), { ir: 'https://sa-turno.test/sin-lugar' });
});

test('los robots de vista previa se reconocen por su nombre', () => {
  for (const ua of ['WhatsApp/2.23.20.0 A', 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'TelegramBot (like TwitterBot)']) assert.ok(ROBOTS.test(ua), ua);
  assert.ok(!ROBOTS.test('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'));
});
