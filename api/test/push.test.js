import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as webpush from 'web-push';
import { ahoraEn, diaSemana, sumarDias } from '../../compartido/fechas.js';
import { crearOperaciones } from '../../compartido/operaciones.js';
import { crearPush } from '../../compartido/push.js';
import { baseEnMemoria } from '../../whatsapp-web/test/baseEnMemoria.js';
import { crearInstalable } from '../instalable.js';
import { atender, fallar } from '../protocolo.js';

const { inicial, logo, ...negocio } = JSON.parse(readFileSync(new URL('../../negocios/barberia-norte.json', import.meta.url), 'utf8'));
let fecha = sumarDias(ahoraEn(negocio.zonaHoraria).fecha, 2);
while (diaSemana(fecha) !== 3) fecha = sumarDias(fecha, 1);
const marca = (d) => ({ toDate: () => d, toMillis: () => d.getTime() });

const equipo = (n) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/equipo-${n}`,
  claves: { p256dh: 'BIPUL12DLfytvTajnryr2PRdAgXS3HGKiLqndGcJGabyhHheJYlNGCeXl1dn18gSJ1WAkAPIxr4gK0_dQds4yiI', auth: 'FPssNDTKnInHVndSTdbKFw' }
});

function preparar({ falla = {} } = {}) {
  const semilla = {
    [`negocios/${negocio.id}`]: negocio,
    'usuarios/duenio': { negocioId: negocio.id },
    'usuarios/socio': { negocioId: negocio.id },
    'usuarios/otro': { negocioId: 'otro-negocio' }
  };
  inicial.servicios.forEach((s) => (semilla[`negocios/${negocio.id}/servicios/${s.id}`] = { activo: true, ...s }));
  inicial.equipo.forEach((p) => (semilla[`negocios/${negocio.id}/equipo/${p.id}`] = { activo: true, horario: inicial.horario, ...p }));
  const db = baseEnMemoria(semilla);
  const FieldValue = { serverTimestamp: () => 'ahora', increment: (n) => n, arrayUnion: (x) => [x] };
  const enviados = [];
  const push = crearPush({
    db,
    FieldValue,
    fallar,
    contacto: 'https://web',
    webpush: {
      generateVAPIDKeys: webpush.generateVAPIDKeys,
      async sendNotification(suscripcion, cuerpo, opciones) {
        const statusCode = falla[suscripcion.endpoint];
        if (statusCode) throw Object.assign(new Error('rechazado'), { statusCode });
        enviados.push({ ...JSON.parse(cuerpo), a: suscripcion.endpoint, opciones });
      }
    }
  });
  const operaciones = {
    ...crearOperaciones({
      db,
      FieldValue,
      Timestamp: { fromDate: marca, now: () => marca(new Date()) },
      fallar,
      linksDe: (n, id, token) => ({ link: `https://web/${n.id}/turno/${id}?t=${token}`, linkReservas: `https://web/${n.id}` }),
      notificar: push.notificar
    }),
    ...push.operaciones
  };
  const llamar = (nombre, data, uid) =>
    atender({ operaciones, nombre, autorizacion: uid && `Bearer ${uid}`, cuerpo: { data: { negocioId: negocio.id, ...data } }, verificarToken: async (t) => ({ uid: t }) });
  const guardados = () => [...db.datos.keys()].filter((k) => k.includes('/dispositivos/'));
  return { db, llamar, enviados, guardados };
}

const pedido = { servicioId: 'corte', personaId: 'leo', fecha, hora: 660, cliente: { nombre: 'Juan Pérez', telefono: '3511234567' } };

test('avisa cuando un cliente reserva, cambia y cancela', async () => {
  const { llamar, enviados } = preparar();
  assert.equal((await llamar('guardarDispositivo', { ...equipo(1), nombre: 'Android' }, 'duenio')).estado, 200);
  const { id: turnoId, token } = (await llamar('reservar', pedido)).cuerpo.result;
  await llamar('cambiarTurno', { turnoId, token, fecha, hora: 720, personaId: 'leo' });
  await llamar('cancelarTurno', { turnoId, token, motivo: 'Me enfermé' });

  assert.deepEqual(enviados.map((e) => e.tipo), ['nuevo', 'cambio', 'cancelacion']);
  assert.equal(enviados[0].titulo, 'Juan Pérez reservó un turno');
  assert.match(enviados[1].detalle, /ahora .* a las 12:00\. Antes era a las 11:00$/);
  assert.match(enviados[2].detalle, /Motivo: Me enfermé$/);
  assert.equal(enviados[0].url, `/${negocio.id}/panel/agenda?fecha=${fecha}&turno=${turnoId}`);
  assert.match(enviados[2].url, /&cancelado=1$/);
  assert.match(enviados[0].whatsapp, /^https:\/\/wa\.me\/549351/);
  assert.equal(enviados[0].opciones.urgency, 'high');
});

test('lo que hace el propio negocio no se le avisa', async () => {
  const { llamar, enviados } = preparar();
  await llamar('guardarDispositivo', equipo(1), 'duenio');
  const { id: turnoId } = (await llamar('reservar', pedido, 'duenio')).cuerpo.result;
  await llamar('cancelarTurno', { turnoId }, 'duenio');
  assert.equal(enviados.length, 0);
});

test('cada dispositivo elige qué recibe', async () => {
  const { llamar, enviados, guardados } = preparar();
  await llamar('guardarDispositivo', { ...equipo(1), ajustes: { nuevos: false, cambios: true, cancelaciones: true } }, 'duenio');
  await llamar('guardarDispositivo', { ...equipo(2), ajustes: { cancelaciones: false } }, 'socio');
  const { id: turnoId, token } = (await llamar('reservar', pedido)).cuerpo.result;
  assert.deepEqual(enviados.map((e) => e.a), [equipo(2).endpoint]);
  await llamar('cancelarTurno', { turnoId, token });
  assert.deepEqual(enviados.map((e) => e.a), [equipo(2).endpoint, equipo(1).endpoint]);

  await llamar('quitarDispositivo', { endpoint: equipo(1).endpoint }, 'duenio');
  assert.equal(guardados().length, 1);
});

test('deja de mandar a quien perdió el acceso y a los navegadores dados de baja', async () => {
  const { db, llamar, enviados, guardados } = preparar({ falla: { [equipo(2).endpoint]: 410 } });
  await llamar('guardarDispositivo', equipo(1), 'socio');
  await llamar('guardarDispositivo', equipo(2), 'duenio');
  await llamar('guardarDispositivo', equipo(3), 'duenio');
  db.datos.delete('usuarios/socio');
  assert.equal((await llamar('reservar', pedido)).estado, 200);
  assert.deepEqual(enviados.map((e) => e.a), [equipo(3).endpoint]);
  assert.equal(guardados().length, 1);
});

test('si el servicio de avisos falla, el turno se guarda igual', async () => {
  const { llamar, guardados } = preparar({ falla: { [equipo(1).endpoint]: 500 } });
  await llamar('guardarDispositivo', equipo(1), 'duenio');
  assert.equal((await llamar('reservar', pedido)).estado, 200);
  assert.equal(guardados().length, 1);
});

test('no se registra un dispositivo ajeno ni una dirección cualquiera', async () => {
  const { llamar, guardados } = preparar();
  assert.equal((await llamar('guardarDispositivo', equipo(1))).estado, 403);
  assert.equal((await llamar('guardarDispositivo', equipo(1), 'otro')).estado, 403);
  for (const endpoint of ['http://fcm.googleapis.com/x', 'https://169.254.169.254/x', 'https://fcm.googleapis.com.malo.com/x', 'no es una dirección']) {
    assert.equal((await llamar('guardarDispositivo', { ...equipo(1), endpoint }, 'duenio')).estado, 400);
  }
  assert.equal(guardados().length, 0);
});

test('la clave pública es siempre la misma y la privada no sale', async () => {
  const { db, llamar } = preparar();
  const [a, b] = await Promise.all([llamar('claveDeAvisos'), llamar('claveDeAvisos')]);
  assert.deepEqual(a.cuerpo.result, b.cuerpo.result);
  assert.deepEqual(Object.keys(a.cuerpo.result), ['clave']);
  assert.equal(db.datos.get('sistema/push').publica, a.cuerpo.result.clave);
});

test('la prueba llega solo a ese dispositivo', async () => {
  const { llamar, enviados } = preparar();
  await llamar('guardarDispositivo', equipo(1), 'duenio');
  await llamar('guardarDispositivo', equipo(2), 'duenio');
  assert.equal((await llamar('probarDispositivo', { endpoint: equipo(2).endpoint }, 'duenio')).estado, 200);
  assert.deepEqual(enviados.map((e) => [e.tipo, e.a]), [['prueba', equipo(2).endpoint]]);
  assert.equal((await llamar('probarDispositivo', { endpoint: equipo(3).endpoint }, 'duenio')).estado, 400);
});

test('la app instalada lleva el nombre y el logo del negocio', async () => {
  const pedir = crearInstalable({ db: baseEnMemoria({ [`negocios/${negocio.id}`]: negocio }) });
  const manifiesto = JSON.parse((await pedir(negocio.id, 'manifiesto.json')).cuerpo);
  assert.equal(manifiesto.name, negocio.nombre);
  assert.equal(manifiesto.start_url, `/${negocio.id}/panel`);
  assert.equal(manifiesto.scope, manifiesto.start_url);
  const [ruta, version] = manifiesto.icons.find((i) => i.sizes === '512x512' && i.purpose === 'maskable').src.split('?v=');
  const icono = await pedir(negocio.id, ruta.split('/').at(-1), version);
  assert.equal(icono.tipo, 'image/png');
  assert.equal(icono.cuerpo.readUInt32BE(16), 512);
  assert.match(icono.cache, /immutable/);
  assert.equal(await pedir('no-existe', 'manifiesto.json'), null);
  assert.equal(await pedir(negocio.id, '../otra-cosa'), null);
});
