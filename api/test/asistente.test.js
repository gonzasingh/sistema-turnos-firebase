import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { crearAgente, horaInventada, horasEn, precioInventado } from '../../compartido/agente.js';
import { crearCofre } from '../../compartido/cofre.js';
import { ahoraEn, diaSemana, sumarDias } from '../../compartido/fechas.js';
import { crearReservas } from '../../compartido/reservas.js';
import { crearAsistente } from '../asistente.js';
import { viaDe } from '../../compartido/mensajes.js';
import { numeroDeContacto } from '../../compartido/telefono.js';
import { crearMeta, firmaValida } from '../meta.js';
import { fallar } from '../protocolo.js';
import { crearEntrantes } from '../whatsapp.js';
import { FieldValue, Timestamp, crearMemoria } from './memoria.js';

const { inicial, logo, ...negocio } = JSON.parse(readFileSync(new URL('../../negocios/barberia-norte.json', import.meta.url), 'utf8'));
// Un miércoles que viene: la barbería abre de 10 a 20.
let fecha = sumarDias(ahoraEn(negocio.zonaHoraria).fecha, 2);
while (diaSemana(fecha) !== 3) fecha = sumarDias(fecha, 1);

const TELEFONO = '5493511234567';
const cofre = crearCofre('una-clave-de-cifrado-bien-larga-para-probar');
const linksDe = (n, id, token) => ({ link: `https://web/${n.id}/turno/${id}?t=${token}`, linkReservas: `https://web/${n.id}` });

function preparar({ config = {}, extra = {}, plan } = {}) {
  const semilla = {
    [`negocios/${negocio.id}`]: { ...negocio, whatsapp: { ...negocio.whatsapp, conectado: true }, ...(plan ? { plan } : {}) },
    [`negocios/${negocio.id}/ajustes/agente`]: { activo: true, claveCargada: true, avisarA: '3519998877', ...config },
    [`negocios/${negocio.id}/privado/gemini`]: { clave: cofre.cerrar('clave-de-gemini-de-prueba-123456') },
    'usuarios/duenio': { negocioId: negocio.id, rol: 'dueño' },
    ...extra
  };
  inicial.servicios.forEach((s, i) => (semilla[`negocios/${negocio.id}/servicios/${s.id}`] = { activo: true, orden: i, precio: 9000, ...s }));
  inicial.equipo.forEach((p, i) => (semilla[`negocios/${negocio.id}/equipo/${p.id}`] = { activo: true, orden: i, horario: inicial.horario, ...p }));
  const db = crearMemoria(semilla);
  const reservas = crearReservas({ db, FieldValue, Timestamp, fallar, linksDe });
  const pedidos = [];
  const pasos = [];
  // Gemini de mentira: cada paso recibe lo que se le pidió y devuelve lo que "contesta".
  const modelo = async (pedido) => {
    pedidos.push(structuredClone({ sistema: pedido.sistema, contenidos: pedido.contenidos }));
    const paso = pasos.shift();
    if (!paso) throw new Error('El guion no tiene más pasos');
    return paso(pedido);
  };
  const agente = crearAgente({ db, FieldValue, Timestamp, reservas, modelo, claveDe: async () => 'clave' });
  const decir = (texto, otros = {}) => agente.atender({ negocioId: negocio.id, telefono: TELEFONO, nombre: 'Juan Pérez', texto, ...otros });
  const docs = (ruta) => Object.entries(db.volcar()).filter(([k]) => k.startsWith(ruta) && !k.slice(ruta.length).includes('/'));
  return { db, agente, reservas, pasos, pedidos, decir, docs };
}

const llamar = (name, args) => () => ({ role: 'model', parts: [{ functionCall: { name, args } }] });
const decirTexto = (text) => () => ({ role: 'model', parts: [{ text }] });
const respuestaDe = (pedido, nombre) => pedido.contenidos.at(-1).parts.find((p) => p.functionResponse?.name === nombre)?.functionResponse.response;

test('busca horarios, reserva por el chat y deja la confirmación en la cola', async () => {
  const { pasos, pedidos, decir, docs } = preparar();
  let ofrecidos;
  pasos.push(llamar('buscar_horarios', { servicio_id: 'corte', fecha, persona_id: 'leo' }), (p) => {
    ofrecidos = respuestaDe(p, 'buscar_horarios');
    return decirTexto(`Tengo ${ofrecidos.dias[0].horarios[0]} o ${ofrecidos.dias[0].horarios[1]} con Leo. ¿Cuál te queda?`)();
  });
  const primera = await decir('Hola, quiero un corte el miércoles con Leo');
  assert.equal(ofrecidos.dias[0].fecha, fecha);
  assert.equal(ofrecidos.dias[0].horarios[0], '10:00');
  assert.match(primera.mensajes[0].texto, /10:00 o 10:15/);
  assert.match(pedidos[0].sistema, /Corte \[id: corte\], dura 30 min, \$9\.000/);
  assert.match(pedidos[0].sistema, new RegExp(`${fecha}`));

  pasos.push(llamar('reservar_turno', { servicio_id: 'corte', persona_id: 'leo', fecha, hora: '10:15', nombre: 'Juan Pérez' }), (p) => {
    assert.equal(respuestaDe(p, 'reservar_turno').reservado, true);
    return decirTexto('¡Listo, Juan! Te queda el *miércoles a las 10:15* con Leo.')();
  });
  const segunda = await decir('10:15 dale');
  assert.match(segunda.mensajes[0].texto, /10:15/);

  const turnos = docs(`negocios/${negocio.id}/turnos/`).map(([, t]) => t);
  assert.equal(turnos.length, 1);
  assert.equal(turnos[0].origen, 'whatsapp');
  assert.equal(turnos[0].clienteId, TELEFONO);
  assert.equal(turnos[0].hora, 615);
  const cola = docs(`negocios/${negocio.id}/mensajes/`).map(([, m]) => m);
  assert.ok(cola.some((m) => m.tipo === 'confirmacion' && m.via === 'web' && m.telefono === TELEFONO));

  const charla = docs(`negocios/${negocio.id}/conversaciones/${TELEFONO}/mensajes/`).map(([, m]) => m.de);
  assert.deepEqual(charla.sort(), ['agente', 'agente', 'cliente', 'cliente']);
});

test('ve los horarios de la noche y sabe decir si una hora puntual está libre', async () => {
  const { pasos, decir, reservas, db } = preparar();
  const negocioDb = { id: negocio.id, ...(await db.doc(`negocios/${negocio.id}`).get()).data() };
  await reservas.crearTurno(negocioDb, { servicioId: 'corte', personaId: 'leo', fecha, hora: 18 * 60, cliente: { nombre: 'Ana', telefono: '3517776655' } });
  const vistos = [];
  const mirar = (args) => [llamar('buscar_horarios', { servicio_id: 'corte', persona_id: 'leo', ...args }), (p) => (vistos.push(respuestaDe(p, 'buscar_horarios')), decirTexto('Dale.')())];
  pasos.push(
    ...mirar({ fecha }),
    ...mirar({ fecha, hora: '19:00' }),
    ...mirar({ fecha, hora: '18:00' }),
    ...mirar({ fecha, hora: '20:00' }),
    ...mirar({ fecha, hora: '19:00', franja: 'tarde' }),
    ...mirar({ desde: fecha }),
    ...mirar({ fecha, hora: '19:10' }),
    ...mirar({ fecha: sumarDias(fecha, 5), hora: '19:00' })
  );
  for (let i = 0; i < 8; i++) await decir('¿Tenés a las 19 con Leo?');
  const [todo, libre, ocupada, cerrado, conFranja, semana, suelta, lunes] = vistos;

  assert.ok(todo.dias[0].horarios.includes('19:00'));
  assert.ok(todo.dias[0].horarios.includes('19:30'));
  assert.ok(!todo.dias[0].horarios.includes('18:00'));
  assert.equal(todo.dias[0].hay_mas, undefined);

  assert.equal(libre.dias[0].pedida, 'libre');
  assert.ok(libre.dias[0].horarios.includes('19:00'));
  assert.equal(ocupada.dias[0].pedida, 'ocupada');
  assert.deepEqual(ocupada.dias[0].horarios, ['17:00', '17:15', '17:30', '18:30', '18:45', '19:00']);
  assert.equal(cerrado.dias[0].pedida, 'fuera de horario');
  assert.ok(cerrado.dias[0].horarios.includes('19:30'));
  assert.equal(conFranja.dias[0].pedida, 'libre');

  assert.equal(semana.dias[0].fecha, fecha);
  assert.deepEqual(semana.dias[0].libre, ['10:00 a 17:30', '18:30 a 19:30']);
  assert.equal(semana.dias[0].hay_mas, true);
  assert.match(semana.nota, /buscá con fecha y hora/);
  assert.match(suelta.dias[0].pedida, /cada 15 min/);
  assert.deepEqual(lunes, { servicio: 'Corte', con: 'Leo', dias: [], nota: 'Leo no atiende ese día.' });
});

test('si inventa un horario se le pide que lo corrija y, si insiste, pasa a una persona', async () => {
  const { pasos, pedidos, decir, db } = preparar();
  pasos.push(decirTexto('Tengo lugar a las 16:40.'), decirTexto('Sí, a las 16:40 seguro.'));
  const r = await decir('¿Tenés para hoy?');
  assert.match(pedidos[1].contenidos.at(-1).parts[0].text, /\[Control interno\] El horario 16:40/);
  assert.match(r.mensajes[0].texto, /revisar los horarios/);
  const charla = (await db.doc(`negocios/${negocio.id}/conversaciones/${TELEFONO}`).get()).data();
  assert.equal(charla.atiende, 'persona');
  assert.equal(r.avisoEquipo, '5493519998877');
});

test('los controles de precio y de horario', () => {
  assert.equal(precioInventado('Sale $9.000', new Set([9000])), null);
  assert.equal(precioInventado('Los dos te salen $18.000', new Set([9000])), null);
  assert.equal(precioInventado('Te queda en $7.500', new Set([9000])), 7500);
  assert.deepEqual(horasEn('A las 9:30 o a las 18:00, sale $12.500'), ['09:30', '18:00']);
  assert.equal(horaInventada('a las 10:00', new Set(['10:00'])), null);
});

test('solo cancela turnos de quien escribe', async () => {
  const { pasos, decir, reservas, db } = preparar();
  const negocioDb = { id: negocio.id, ...(await db.doc(`negocios/${negocio.id}`).get()).data() };
  const propio = await reservas.crearTurno(negocioDb, { servicioId: 'corte', personaId: 'leo', fecha, hora: 720, cliente: { nombre: 'Juan', telefono: TELEFONO } });
  const ajeno = await reservas.crearTurno(negocioDb, { servicioId: 'corte', personaId: 'leo', fecha, hora: 780, cliente: { nombre: 'Ana', telefono: '3517776655' } });

  let respuestas;
  pasos.push(
    (p) => {
      assert.match(p.sistema, new RegExp(`\\[id: ${propio.turnoId}\\] Corte con Leo`));
      assert.doesNotMatch(p.sistema, new RegExp(ajeno.turnoId));
      return { role: 'model', parts: [{ functionCall: { name: 'cancelar_turno', args: { turno_id: ajeno.turnoId } } }, { functionCall: { name: 'cancelar_turno', args: { turno_id: propio.turnoId } } }] };
    },
    (p) => {
      respuestas = p.contenidos.at(-1).parts.map((x) => x.functionResponse.response);
      return decirTexto('Listo, cancelé tu turno de las 12:00.')();
    }
  );
  await decir('sí, cancelalo');
  assert.match(respuestas[0].error, /no es de este cliente/);
  assert.equal(respuestas[1].cancelado, true);
  assert.equal((await db.doc(`negocios/${negocio.id}/turnos/${propio.turnoId}`).get()).data().estado, 'cancelado');
  assert.equal((await db.doc(`negocios/${negocio.id}/turnos/${ajeno.turnoId}`).get()).data().estado, 'confirmado');
});

test('confirma la asistencia cuando contesta el recordatorio', async () => {
  const { pasos, decir, reservas, db } = preparar();
  const negocioDb = { id: negocio.id, ...(await db.doc(`negocios/${negocio.id}`).get()).data() };
  const { turnoId } = await reservas.crearTurno(negocioDb, { servicioId: 'barba', personaId: 'tomas', fecha, hora: 900, cliente: { nombre: 'Juan', telefono: TELEFONO } });
  pasos.push(llamar('confirmar_asistencia', { turno_id: turnoId }), decirTexto('¡Genial, te esperamos a las 15:00!'));
  const r = await decir('Sí, voy');
  assert.match(r.mensajes[0].texto, /15:00/);
  assert.equal((await db.doc(`negocios/${negocio.id}/turnos/${turnoId}`).get()).data().asistencia, 'confirmada');
});

test('apagado no contesta pero anota la charla; sin el plan, ni eso', async () => {
  const apagado = preparar({ config: { activo: false } });
  const r = await apagado.decir('hola');
  assert.equal(r.apagado, true);
  assert.equal(r.registrar, true);
  assert.equal(apagado.docs(`negocios/${negocio.id}/conversaciones/${TELEFONO}/mensajes/`).length, 1);

  const basico = preparar({ plan: 'basico' });
  const b = await basico.decir('hola');
  assert.equal(b.apagado, true);
  assert.equal(basico.docs(`negocios/${negocio.id}/conversaciones/${TELEFONO}/mensajes/`).length, 0);
  assert.ok((await basico.db.doc(`negocios/${negocio.id}/conversaciones/${TELEFONO}`).get()).data().ultimoEntrante);
});

test('si el dueño tomó la charla se calla, y vuelve a contestar a las 12 horas', async () => {
  const ruta = `negocios/${negocio.id}/conversaciones/${TELEFONO}`;
  const reciente = preparar({ extra: { [ruta]: { atiende: 'persona', personaDesde: Timestamp.fromMillis(Date.now() - 3600000) } } });
  const r = await reciente.decir('¿hola?');
  assert.equal(r.silencio, true);
  assert.equal(r.apagado, undefined);

  const vieja = preparar({ extra: { [ruta]: { atiende: 'persona', personaDesde: Timestamp.fromMillis(Date.now() - 13 * 3600000) } } });
  vieja.pasos.push(decirTexto('¡Hola! ¿En qué te ayudo?'));
  assert.equal((await vieja.decir('¿hola?')).mensajes.length, 1);
});

test('si Gemini falla no contesta y anota el error para el panel', async () => {
  const { pasos, decir, db } = preparar();
  pasos.push(() => {
    throw new Error('Se llegó al límite de uso de Gemini por ahora.');
  });
  const r = await decir('hola');
  assert.equal(r.apagado, true);
  assert.match((await db.doc(`negocios/${negocio.id}/ajustes/agente`).get()).data().ultimoError.mensaje, /límite/);
});

test('la prueba del panel no guarda turnos', async () => {
  const { pasos, db, agente, docs } = preparar({ config: { activo: false } });
  const asistente = crearAsistente({ db, FieldValue, Timestamp, fallar, cofre, agente });
  pasos.push(llamar('reservar_turno', { servicio_id: 'corte', fecha, hora: '11:00', nombre: 'Prueba' }), (p) => {
    assert.equal(respuestaDe(p, 'reservar_turno').reservado, true);
    return decirTexto('Listo, te anoté a las 11:00.')();
  });
  const r = await asistente.probarAgente({ negocioId: negocio.id, texto: 'Quiero un corte a las 11' }, { uid: 'duenio' });
  assert.match(r.mensajes[0].texto, /11:00/);
  assert.equal(docs(`negocios/${negocio.id}/turnos/`).length, 0);
  await asistente.probarAgente({ negocioId: negocio.id, reiniciar: true }, { uid: 'duenio' });
  assert.equal(Object.keys(db.volcar()).filter((k) => k.includes('prueba-duenio')).length, 0);
});

test('responder desde el panel deja el mensaje en la cola y corre al asistente', async () => {
  const ruta = `negocios/${negocio.id}/conversaciones/${TELEFONO}`;
  const { db, agente, docs } = preparar({ extra: { [ruta]: { atiende: 'agente', sinLeer: 2 } } });
  const asistente = crearAsistente({ db, FieldValue, Timestamp, fallar, cofre, agente });
  await assert.rejects(asistente.responderConversacion({ negocioId: negocio.id, telefono: TELEFONO, texto: 'hola' }, { uid: 'otro' }), /No tenés acceso/);
  await asistente.responderConversacion({ negocioId: negocio.id, telefono: TELEFONO, texto: 'Te llamo en un rato' }, { uid: 'duenio' });
  const cola = docs(`negocios/${negocio.id}/mensajes/`).map(([, m]) => m);
  assert.equal(cola[0].tipo, 'chat');
  assert.equal(cola[0].via, 'web');
  const charla = (await db.doc(ruta).get()).data();
  assert.equal(charla.atiende, 'persona');
  assert.equal(charla.sinLeer, 0);
});

test('guarda la clave de Gemini cifrada', async () => {
  const { db, agente } = preparar();
  const asistente = crearAsistente({ db, FieldValue, Timestamp, fallar, cofre, agente, comprobarClave: async () => ['gemini-3.8-flash'] });
  await assert.rejects(asistente.guardarClaveGemini({ negocioId: negocio.id, clave: 'corta' }, { uid: 'duenio' }), /no parece completa/);
  await asistente.guardarClaveGemini({ negocioId: negocio.id, clave: 'AIzaSyClaveDePruebaDeVeinteLetras' }, { uid: 'duenio' });
  const guardada = (await db.doc(`negocios/${negocio.id}/privado/gemini`).get()).data().clave;
  assert.notEqual(guardada, 'AIzaSyClaveDePruebaDeVeinteLetras');
  assert.equal(cofre.abrir(guardada), 'AIzaSyClaveDePruebaDeVeinteLetras');
  assert.equal((await db.doc(`negocios/${negocio.id}/ajustes/agente`).get()).data().terminaEn, 'tras');
});

function metaDePrueba(db, respuestas = {}, opciones = {}) {
  const llamadas = [];
  const pedir = async (url, opciones = {}) => {
    const cuerpo = opciones.body ? JSON.parse(opciones.body) : null;
    llamadas.push({ url, cuerpo });
    const r = respuestas.siguiente?.(url, cuerpo);
    if (r) return r;
    return { ok: true, json: async () => ({ messages: [{ id: `wamid.${llamadas.length}` }] }) };
  };
  return { meta: crearMeta({ db, FieldValue, Timestamp, cofre, pedir, appSecret: 'secreto', ...opciones }), llamadas };
}

test('la firma del webhook de Meta', () => {
  const cuerpo = Buffer.from('{"entry":[]}');
  const firma = `sha256=${createHmac('sha256', 'secreto').update(cuerpo).digest('hex')}`;
  assert.equal(firmaValida(cuerpo, firma, 'secreto'), true);
  assert.equal(firmaValida(cuerpo, firma, 'otro'), false);
  assert.equal(firmaValida(cuerpo, undefined, 'secreto'), false);
});

test('por Meta: contesta el asistente y después sale la confirmación', async () => {
  const p = preparar();
  const negocioMeta = { whatsapp: { via: 'meta', phoneNumberId: '1234567', conectado: true } };
  await p.db.doc(`negocios/${negocio.id}`).set(negocioMeta, { merge: true });
  await p.db.doc(`negocios/${negocio.id}/privado/meta`).set({ token: cofre.cerrar('token-de-meta') });
  const { meta, llamadas } = metaDePrueba(p.db);
  const atenderEntrante = crearEntrantes({ db: p.db, FieldValue, meta, agente: p.agente, linksDe });

  p.pasos.push(llamar('reservar_turno', { servicio_id: 'corte', fecha, hora: '17:00', nombre: 'Juan Pérez' }), decirTexto('¡Listo! Te espero a las 17:00.'));
  const cuerpo = {
    entry: [{ changes: [{ value: { metadata: { phone_number_id: '1234567' }, contacts: [{ wa_id: '543511234567', profile: { name: 'Juan' } }], messages: [{ id: 'wamid.A', from: '543511234567', type: 'text', text: { body: 'turno 17 hs' } }] } }] }]
  };
  assert.match(await meta.recibir(cuerpo, atenderEntrante), /Respondió/);
  assert.equal(await meta.recibir(cuerpo, atenderEntrante), null, 'el mismo mensaje no se atiende dos veces');

  assert.equal(llamadas[0].cuerpo.to, '543511234567');
  assert.equal(llamadas[0].cuerpo.text.body, '¡Listo! Te espero a las 17:00.');
  assert.equal(llamadas[1].cuerpo.to, TELEFONO);
  assert.equal(llamadas[1].cuerpo.type, 'interactive', 'escribió recién: la confirmación sale con el botón');
  const { interactive } = llamadas[1].cuerpo;
  assert.equal(interactive.type, 'cta_url');
  assert.equal(interactive.action.parameters.display_text, 'Barbería Norte');
  assert.match(interactive.action.parameters.url, /^https:\/\/web\/barberia-norte\/turno\//);
  assert.doesNotMatch(interactive.body.text, /https:\/\/web/, 'el link largo no va en el texto');
  assert.match(interactive.body.text, /Para cambiarlo o cancelarlo:$/);
  assert.equal(interactive.header, undefined, 'sin dirección del logo no hay encabezado');
  const turno = p.docs(`negocios/${negocio.id}/turnos/`)[0][1];
  assert.equal(turno.clienteId, TELEFONO);
  const enviada = p.docs(`negocios/${negocio.id}/mensajes/`).map(([, m]) => m).find((m) => m.tipo === 'confirmacion');
  assert.equal(enviada.estado, 'enviado');
});

test('por Meta: fuera de las 24 h el aviso sale con plantilla, y prueba sin el 9', async () => {
  const p = preparar();
  await p.db.doc(`negocios/${negocio.id}`).set({ whatsapp: { via: 'meta', phoneNumberId: '1234567', conectado: true } }, { merge: true });
  await p.db.doc(`negocios/${negocio.id}/privado/meta`).set({ token: cofre.cerrar('token-de-meta') });
  let primera = true;
  const { meta, llamadas } = metaDePrueba(p.db, {
    siguiente: () => {
      if (!primera) return null;
      primera = false;
      return { ok: false, status: 400, json: async () => ({ error: { code: 131030, message: 'Recipient not in allowed list' } }) };
    }
  });
  const negocioDb = { id: negocio.id, ...(await p.db.doc(`negocios/${negocio.id}`).get()).data() };
  const { turnoId } = await p.reservas.crearTurno(negocioDb, { servicioId: 'corte', personaId: 'leo', fecha, hora: 600, cliente: { nombre: 'Juan', telefono: TELEFONO } });
  assert.equal(await meta.despachar(negocioDb, { turnoId }), 1);
  assert.equal(llamadas[1].cuerpo.to, '543511234567');
  assert.equal(llamadas[1].cuerpo.type, 'template');
  assert.equal(llamadas[1].cuerpo.template.name, 'turno_confirmado');

  // Los recordatorios los manda la tarea programada cuando les llega la hora.
  const recordatorio = p.docs(`negocios/${negocio.id}/mensajes/`).find(([, m]) => m.tipo === 'recordatorio24');
  await p.db.doc(recordatorio[0]).update({ proximoIntento: Timestamp.fromMillis(Date.now() - 1000) });
  assert.equal(await meta.despacharVencidos(), 1);
  assert.equal((await p.db.doc(recordatorio[0]).get()).data().estado, 'enviado');
});

test('por Meta: con logo, el botón lleva el logo arriba; si Meta lo rechaza, sale sin él y después como texto', async () => {
  const p = preparar();
  await p.db.doc(`negocios/${negocio.id}`).set({ whatsapp: { via: 'meta', phoneNumberId: '1234567', conectado: true } }, { merge: true });
  await p.db.doc(`negocios/${negocio.id}/privado/meta`).set({ token: cofre.cerrar('token-de-meta') });
  await p.db.doc(`negocios/${negocio.id}/conversaciones/${TELEFONO}`).set({ ultimoEntrante: Timestamp.fromMillis(Date.now() - 60000) });
  let rechazos = 1;
  const { meta, llamadas } = metaDePrueba(
    p.db,
    {
      siguiente: (url, cuerpo) => {
        if (cuerpo?.type !== 'interactive' || rechazos-- <= 0) return null;
        return { ok: false, status: 400, json: async () => ({ error: { code: 131053, message: 'Media upload error' } }) };
      }
    },
    { encabezado: () => 'https://web/api/logo/barberia-norte/banner.jpg?v=1' }
  );
  const negocioDb = { id: negocio.id, ...(await p.db.doc(`negocios/${negocio.id}`).get()).data() };
  const { turnoId } = await p.reservas.crearTurno(negocioDb, { servicioId: 'corte', personaId: 'leo', fecha, hora: 600, cliente: { nombre: 'Juan', telefono: TELEFONO } });
  assert.equal(await meta.despachar(negocioDb, { turnoId }), 1);
  assert.equal(llamadas[0].cuerpo.interactive.header.image.link, 'https://web/api/logo/barberia-norte/banner.jpg?v=1');
  assert.equal(llamadas[1].cuerpo.type, 'interactive');
  assert.equal(llamadas[1].cuerpo.interactive.header, undefined, 'el segundo intento va sin el logo');
  const [ruta, enviada] = p.docs(`negocios/${negocio.id}/mensajes/`).find(([, m]) => m.tipo === 'confirmacion');
  assert.equal(enviada.estado, 'enviado');
  assert.equal(enviada.modo, 'boton');

  // Si Meta avisa después que no lo pudo entregar, sale una vez más como texto, con el link.
  const estado = { entry: [{ changes: [{ value: { statuses: [{ id: enviada.idExterno, status: 'failed', errors: [{ code: 131026, title: 'Message undeliverable' }] }] } }] }] };
  await meta.recibir(estado, async () => null);
  const ultima = llamadas.at(-1).cuerpo;
  assert.equal(ultima.type, 'text');
  assert.match(ultima.text.body, /\/turno\//);
  const otra = (await p.db.doc(ruta).get()).data();
  assert.equal(otra.estado, 'enviado');
  assert.equal(otra.modo, 'texto');
  assert.equal(otra.sinBoton, true);
});

test('por Meta: un token vencido no se reintenta de otra forma', async () => {
  const p = preparar();
  await p.db.doc(`negocios/${negocio.id}`).set({ whatsapp: { via: 'meta', phoneNumberId: '1234567', conectado: true } }, { merge: true });
  await p.db.doc(`negocios/${negocio.id}/privado/meta`).set({ token: cofre.cerrar('token-de-meta') });
  await p.db.doc(`negocios/${negocio.id}/conversaciones/${TELEFONO}`).set({ ultimoEntrante: Timestamp.fromMillis(Date.now() - 60000) });
  const { meta, llamadas } = metaDePrueba(p.db, {
    siguiente: () => ({ ok: false, status: 401, json: async () => ({ error: { code: 190, message: 'Session has expired' } }) })
  });
  const negocioDb = { id: negocio.id, ...(await p.db.doc(`negocios/${negocio.id}`).get()).data() };
  const { turnoId } = await p.reservas.crearTurno(negocioDb, { servicioId: 'corte', personaId: 'leo', fecha, hora: 600, cliente: { nombre: 'Juan', telefono: TELEFONO } });
  await meta.despachar(negocioDb, { turnoId });
  assert.equal(llamadas.length, 1);
  const [, msj] = p.docs(`negocios/${negocio.id}/mensajes/`).find(([, m]) => m.tipo === 'confirmacion');
  assert.equal(msj.estado, 'pendiente');
  assert.match(msj.error, /#190/);
});

const RUTA_CHARLA = `negocios/${negocio.id}/conversaciones/${TELEFONO}`;
const hace = (ms) => Timestamp.fromMillis(Date.now() - ms);

test('si el dueño contesta desde el celular, el asistente se corre de esa charla', async () => {
  const p = preparar({ extra: { [RUTA_CHARLA]: { atiende: 'agente', sinLeer: 2, ultimoEntrante: hace(60000) } } });
  assert.equal(await p.agente.escribioElNegocio(negocio, { telefono: TELEFONO, texto: 'Hola, te contesto yo' }), 'persona');
  const charla = (await p.db.doc(RUTA_CHARLA).get()).data();
  assert.equal(charla.atiende, 'persona');
  assert.equal(charla.sinLeer, 0);
  assert.equal(charla.ultimoTexto, 'Hola, te contesto yo');
  assert.equal(p.docs(`${RUTA_CHARLA}/mensajes/`)[0][1].de, 'persona');
  assert.equal((await p.decir('dale, gracias')).silencio, true);
});

test('el mensaje de bienvenida de la app no frena al asistente', async () => {
  const p = preparar({ extra: { [RUTA_CHARLA]: { atiende: 'agente', ultimoEntrante: hace(1500) } } });
  assert.equal(await p.agente.escribioElNegocio(negocio, { telefono: TELEFONO, texto: '¡Gracias por escribirnos!' }), 'automatico');
  assert.equal((await p.db.doc(RUTA_CHARLA).get()).data().atiende, 'agente');
  p.pasos.push(decirTexto('¡Hola! ¿En qué te ayudo?'));
  assert.equal((await p.decir('quiero un turno')).mensajes.length, 1);
});

test('si el dueño le escribe a alguien que no es cliente, no se guarda qué le dijo', async () => {
  const p = preparar();
  assert.equal(await p.agente.escribioElNegocio(negocio, { telefono: TELEFONO, texto: 'Llego tarde a cenar' }), 'persona');
  assert.doesNotMatch(JSON.stringify(p.db.volcar()), /Llego tarde/);
  assert.equal((await p.db.doc(RUTA_CHARLA).get()).data().actualizado, undefined, 'no aparece en Chats');
  assert.equal((await p.decir('ok')).silencio, true);
});

test('si el dueño contesta mientras Gemini piensa, no sale la respuesta del asistente', async () => {
  const p = preparar();
  p.pasos.push(async () => {
    await p.agente.escribioElNegocio(negocio, { telefono: TELEFONO, texto: 'Te atiendo yo', enviado: Date.now() + 9000 });
    return decirTexto('Soy el asistente')();
  });
  const r = await p.decir('hola');
  assert.deepEqual([r.mensajes.length, r.silencio, r.apagado], [0, true, undefined]);
  const charla = (await p.db.doc(RUTA_CHARLA).get()).data();
  assert.equal(charla.atiende, 'persona');
  assert.equal(charla.ultimoTexto, 'Te atiendo yo');
});

test('por Meta: lee lo que se manda desde el celular una sola vez, sin contar borrados', async () => {
  const p = preparar({ extra: { [RUTA_CHARLA]: { atiende: 'agente', ultimoEntrante: hace(60000) } } });
  await p.db.doc(`negocios/${negocio.id}`).set({ whatsapp: { via: 'meta', phoneNumberId: '1234567', conectado: true } }, { merge: true });
  const { meta } = metaDePrueba(p.db);
  const eco = (m) => ({ entry: [{ id: '99', changes: [{ field: 'smb_message_echoes', value: { metadata: { phone_number_id: '1234567' }, message_echoes: [{ from: '5493510000000', to: '543511234567', timestamp: String(Math.floor(Date.now() / 1000)), ...m }] } }] }] });
  const nadie = async () => assert.fail('no es un mensaje de un cliente');
  const recibir = (m) => meta.recibir(eco(m), nadie, p.agente.escribioElNegocio);

  assert.equal(await recibir({ id: 'wamid.R', type: 'revoke', revoke: { original_message_id: 'wamid.X' } }), null);
  assert.equal((await p.db.doc(RUTA_CHARLA).get()).data().atiende, 'agente');
  assert.match(await recibir({ id: 'wamid.E', type: 'image', image: { id: '5' } }), /desde el celular/);
  assert.equal(await recibir({ id: 'wamid.E', type: 'image', image: { id: '5' } }), null, 'el mismo aviso no se anota dos veces');
  const charla = (await p.db.doc(RUTA_CHARLA).get()).data();
  assert.equal(charla.atiende, 'persona');
  assert.equal(charla.ultimoTexto, 'Mandó una foto');
  assert.equal(p.docs(`${RUTA_CHARLA}/mensajes/`).length, 1);
});

test('por Meta: si el dueño desconecta el número desde el celular, dejan de salir los avisos', async () => {
  const p = preparar();
  const ficha = p.db.doc(`negocios/${negocio.id}`);
  const { meta } = metaDePrueba(p.db);
  const cuenta = (event, id = '1') => ({ entry: [{ id, changes: [{ field: 'account_update', value: { event, waba_info: { waba_id: '555666' } } }] }] });
  await ficha.set({ whatsapp: { via: 'meta', phoneNumberId: '1234567', wabaId: '555666', enCelular: false, conectado: true } }, { merge: true });
  assert.equal(await meta.recibir(cuenta('PARTNER_REMOVED')), null, 'una conexión con token propio no depende de eso');
  assert.equal(viaDe((await ficha.get()).data()), 'meta');

  await ficha.update({ 'whatsapp.enCelular': true });
  assert.match(await meta.recibir(cuenta('PARTNER_REMOVED')), /se desconectó/);
  assert.equal(viaDe((await ficha.get()).data()), null);
  assert.match(await meta.recibir(cuenta('ACCOUNT_RECONNECTED')), /se volvió a conectar/);
  assert.equal(viaDe((await ficha.get()).data()), 'meta');
  assert.equal(await meta.recibir(cuenta('VERIFIED_ACCOUNT')), null);
});

test('conecta el número del celular con el código de la ventana de Meta', async () => {
  const p = preparar({ extra: { 'negocios/otro': { nombre: 'Otro', whatsapp: { via: 'meta', phoneNumberId: '1111111' } } } });
  let numeros = [
    { id: '1111111', display_phone_number: '+54 351 111', is_on_biz_app: true, platform_type: 'CLOUD_API' },
    { id: '2222222', display_phone_number: '+54 351 222', is_on_biz_app: true, platform_type: 'CLOUD_API' }
  ];
  const json = (cuerpo) => ({ ok: true, json: async () => cuerpo });
  const respuestas = {
    siguiente: (url) => {
      if (url.includes('/oauth/access_token')) return json({ access_token: 'permiso-del-negocio' });
      if (url.includes('debug_token')) return json({ data: { expires_at: 0, granular_scopes: [{ scope: 'whatsapp_business_management', target_ids: ['555666'] }] } });
      if (url.includes('/phone_numbers')) return json({ data: numeros });
      return json({});
    }
  };
  const { meta, llamadas } = metaDePrueba(p.db, respuestas, { appId: '777', configId: '888' });
  const asistente = crearAsistente({ db: p.db, FieldValue, Timestamp, fallar, cofre, agente: p.agente, meta });
  const pedido = { negocioId: negocio.id, codigo: 'codigo-de-meta' };

  assert.deepEqual(await asistente.registroDeMeta(pedido, { uid: 'duenio' }), { appId: '777', configId: '888', version: 'v24.0' });
  await assert.rejects(asistente.conectarCelular(pedido, { uid: 'otro' }), /No tenés acceso/);
  await assert.rejects(asistente.conectarCelular({ ...pedido, phoneNumberId: '1111111' }, { uid: 'duenio' }), /otro turnero/);

  const r = await asistente.conectarCelular(pedido, { uid: 'duenio' });
  assert.equal(r.numero, '+54 351 222', 'elige el que no usa otro turnero');
  const w = (await p.db.doc(`negocios/${negocio.id}`).get()).data().whatsapp;
  assert.deepEqual([w.via, w.phoneNumberId, w.wabaId, w.enCelular, w.conectado], ['meta', '2222222', '555666', true, true]);
  assert.equal(cofre.abrir((await p.db.doc(`negocios/${negocio.id}/privado/meta`).get()).data().token), 'permiso-del-negocio');
  assert.ok(llamadas.some((l) => l.url.endsWith('/555666/subscribed_apps')));
  assert.ok(!llamadas.some((l) => l.url.includes('/register')), 'registrarlo lo sacaría del celular');

  numeros = [{ id: '3333333', display_phone_number: '+54 351 333', is_on_biz_app: false, platform_type: 'NOT_APPLICABLE' }];
  await assert.rejects(asistente.conectarCelular(pedido, { uid: 'duenio' }), /WhatsApp Business del celular/);

  const sinBoton = crearAsistente({ db: p.db, FieldValue, Timestamp, fallar, cofre, agente: p.agente, meta: metaDePrueba(p.db).meta });
  assert.deepEqual(await sinBoton.registroDeMeta(pedido, { uid: 'duenio' }), { manual: true });
});

test('a los contactos de la lista no les contesta nadie ni se guarda lo que escriben', async () => {
  for (const activo of [true, false]) {
    const p = preparar({ config: { activo } });
    await p.db.doc(`negocios/${negocio.id}`).set({ whatsapp: { via: 'meta', phoneNumberId: '1234567', conectado: true } }, { merge: true });
    await p.db.doc(`negocios/${negocio.id}/privado/meta`).set({ token: cofre.cerrar('token-de-meta') });
    const { meta, llamadas } = metaDePrueba(p.db);
    const asistente = crearAsistente({ db: p.db, FieldValue, Timestamp, fallar, cofre, agente: p.agente, meta });
    assert.deepEqual(await asistente.ignorarContacto({ negocioId: negocio.id, telefono: '351 123-4567', nombre: 'Mamá' }, { uid: 'duenio' }), { telefono: TELEFONO });

    const atenderEntrante = crearEntrantes({ db: p.db, FieldValue, meta, agente: p.agente, linksDe });
    const cuerpo = { entry: [{ changes: [{ value: { metadata: { phone_number_id: '1234567' }, messages: [{ id: 'wamid.M', from: '543511234567', type: 'text', text: { body: '¿venís a comer?' } }] } }] }] };
    assert.match(await meta.recibir(cuerpo, atenderEntrante), /no le contesta/);
    assert.equal(llamadas.length, 0);
    assert.equal(p.pedidos.length, 0, 'Gemini no se entera');
    assert.equal(await p.agente.escribioElNegocio(negocio, { telefono: TELEFONO, texto: 'Sí, llego a las 9' }), 'ignorado');
    assert.doesNotMatch(JSON.stringify(p.db.volcar()), /venís a comer|llego a las 9/);
    assert.equal((await p.db.doc(RUTA_CHARLA).get()).exists, false);
  }
});

test('se suma un contacto desde su charla y se lo puede sacar', async () => {
  const p = preparar({ extra: { [RUTA_CHARLA]: { atiende: 'persona', personaDesde: hace(60000), sinLeer: 3, motivo: 'Pide un descuento', ultimoEntrante: hace(60000) } } });
  const asistente = crearAsistente({ db: p.db, FieldValue, Timestamp, fallar, cofre, agente: p.agente });
  const pedir = (d, uid = 'duenio') => asistente.ignorarContacto({ negocioId: negocio.id, telefono: `+${TELEFONO}`, ...d }, { uid });
  await assert.rejects(pedir({}, 'otro'), /No tenés acceso/);
  await assert.rejects(pedir({ telefono: '4567' }), /Revisá el número/);
  await pedir({ nombre: 'Proveedor' });
  const charla = (await p.db.doc(RUTA_CHARLA).get()).data();
  assert.deepEqual([charla.atiende, charla.sinLeer, charla.motivo], ['agente', 0, ''], 'deja de figurar como que te necesita');
  assert.equal((await p.decir('hola')).ignorado, true);

  await pedir({ quitar: true });
  assert.deepEqual((await p.db.doc(`negocios/${negocio.id}/ajustes/ignorados`).get()).data().contactos, {});
  p.pasos.push(decirTexto('¡Hola! ¿En qué te ayudo?'));
  assert.equal((await p.decir('hola')).mensajes.length, 1);

  const llena = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`54935155500${String(i).padStart(2, '0')}`, '']));
  await p.db.doc(`negocios/${negocio.id}/ajustes/ignorados`).set({ contactos: llena });
  await assert.rejects(pedir({}), /hasta 200/);
});

test('los números de la lista quedan como los de las charlas', () => {
  assert.equal(numeroDeContacto('0351 15 123-4567'), TELEFONO);
  assert.equal(numeroDeContacto('+54 9 351 123 4567'), TELEFONO);
  assert.equal(numeroDeContacto('+598 99 123 456'), '59899123456');
  assert.equal(numeroDeContacto('99 123 45'), '');
  assert.equal(numeroDeContacto('+12'), '');
});

test('con opciones, pide cuáles y reserva todas en un turno con el total', async () => {
  const { pasos, pedidos, decir, docs } = preparar({
    extra: {
      [`negocios/${negocio.id}/servicios/depi`]: {
        nombre: 'Depilación',
        duracion: 30,
        activo: true,
        orden: 9,
        opciones: [
          { id: 'axilas', nombre: 'Axilas', para: 'mujeres', precio: 7150, duracion: 15 },
          { id: 'espalda', nombre: 'Espalda', para: 'hombres', precio: 18250, duracion: 45 },
          { id: 'pecho', nombre: 'Pecho', para: 'hombres', precio: 10100, duracion: 30 },
          { id: 'brazos', nombre: 'Brazos', para: 'hombres', precio: 9050, duracion: 30 }
        ]
      }
    }
  });
  pasos.push(llamar('buscar_horarios', { servicio_id: 'depi', fecha }), (p) => {
    assert.match(respuestaDe(p, 'buscar_horarios').error, /Falta la opción de Depilación/);
    return decirTexto('¿Para qué zona? Axilas sale $7.150 y espalda $18.250.')();
  });
  const r = await decir('Quiero depilarme');
  assert.match(r.mensajes[0].texto, /\$18\.250/);
  assert.match(pedidos[0].sistema, /Espalda \(hombres\) \[opcion_id: espalda\], dura 45 min, \$18\.250/);

  const zonas = { servicio_id: 'depi', opcion_ids: ['espalda', 'pecho', 'brazos'], fecha, hora: '11:00' };
  pasos.push(llamar('buscar_horarios', zonas), (p) => {
    const { precio, dura, servicio } = respuestaDe(p, 'buscar_horarios');
    assert.deepEqual([servicio, precio, dura], ['Depilación: Espalda, Pecho, Brazos (hombres)', '$37.400', '1 h 45 min']);
    return decirTexto('Las tres salen $37.400. ¿Te anoto a las 11:00?')();
  });
  assert.match((await decir('Espalda, pecho y brazos, a las 11')).mensajes[0].texto, /\$37\.400/);

  pasos.push(llamar('reservar_turno', { ...zonas, nombre: 'Juan Pérez' }), decirTexto('¡Listo! Te espero a las 11:00.'));
  await decir('Dale');
  const [[, turno]] = docs(`negocios/${negocio.id}/turnos/`);
  assert.deepEqual([turno.servicioNombre, turno.precio, turno.duracion, turno.opciones.length], ['Depilación: Espalda, Pecho, Brazos (hombres)', 37400, 105, 3]);
});

test('con varias opciones, el asistente sabe la seña del total', async () => {
  const opcion = (id, precio) => ({ id, nombre: id, para: '', precio, duracion: 15 });
  const { pasos, decir } = preparar({
    extra: {
      [`negocios/${negocio.id}`]: { ...negocio, whatsapp: { ...negocio.whatsapp, conectado: true }, cobros: { conectado: true, modo: 'sena', tipo: 'porcentaje', valor: 30 } },
      [`negocios/${negocio.id}/servicios/depi`]: { nombre: 'Depilación', duracion: 30, activo: true, orden: 9, opciones: [opcion('espalda', 18250), opcion('pecho', 10100), opcion('brazos', 9050)] }
    }
  });
  pasos.push(llamar('buscar_horarios', { servicio_id: 'depi', opcion_ids: ['espalda', 'pecho', 'brazos'], fecha, hora: '11:00' }), (p) => {
    assert.equal(respuestaDe(p, 'buscar_horarios').a_pagar_para_confirmar, '$11.220');
    return decirTexto('Son $37.400 y se confirma con una seña de $11.220. ¿Te anoto a las 11:00?')();
  });
  assert.match((await decir('Espalda, pecho y brazos, a las 11')).mensajes[0].texto, /seña de \$11\.220/);
});
