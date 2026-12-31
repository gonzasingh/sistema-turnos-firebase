import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Sin base a la que conectarse, pero con todo cargado: si el servicio no llega a escuchar, algo está mal en index.js.
test('el servicio arranca', { timeout: 30000 }, async () => {
  const servicio = spawn(process.execPath, [fileURLToPath(new URL('../src/index.js', import.meta.url))], {
    env: {
      PATH: process.env.PATH,
      GOOGLE_CLOUD_PROJECT: 'demo-prueba',
      FIRESTORE_EMULATOR_HOST: '127.0.0.1:9',
      APP_URL: 'https://web',
      CLAVE_CIFRADO: 'una-clave-de-cifrado-bien-larga-para-probar'
    }
  });
  let salida = '';
  try {
    await new Promise((listo) => {
      const leer = (t) => {
        salida += t;
        if (salida.includes('Atendiendo a todos')) listo();
      };
      servicio.stdout.on('data', leer);
      servicio.stderr.on('data', leer);
      servicio.on('exit', listo);
    });
  } finally {
    servicio.kill('SIGKILL');
  }
  assert.match(salida, /Atendiendo a todos/);
});
