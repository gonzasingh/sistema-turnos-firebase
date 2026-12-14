// Crea (o le cambia la clave a) la cuenta del administrador. La clave se pide acá y no se guarda en ningún lado.
// Uso: node functions/herramientas/crear-admin.js
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { CLAVE_MINIMA, USUARIO_ADMIN, correoDe } from '../../compartido/negocio.js';

function preguntarOculto(pregunta) {
  let ocultar = false;
  const salida = new Writable({
    write(trozo, codificacion, listo) {
      if (!ocultar) process.stdout.write(trozo, codificacion);
      listo();
    }
  });
  const rl = createInterface({ input: process.stdin, output: salida, terminal: true });
  return new Promise((resolver) => {
    rl.question(pregunta, (respuesta) => {
      rl.close();
      process.stdout.write('\n');
      resolver(respuesta);
    });
    ocultar = true;
  });
}

const clave = await preguntarOculto(`Clave para el usuario "${USUARIO_ADMIN}": `);
if (clave.length < CLAVE_MINIMA) {
  console.error(`Tiene que tener al menos ${CLAVE_MINIMA} caracteres.`);
  process.exit(1);
}
if ((await preguntarOculto('Repetila: ')) !== clave) {
  console.error('No coinciden. No se cambió nada.');
  process.exit(1);
}

initializeApp();
const auth = getAuth();
const db = getFirestore();
const email = correoDe(USUARIO_ADMIN);
const anterior = await auth.getUserByEmail(email).catch((e) => {
  if (e.code !== 'auth/user-not-found') throw e;
  return null;
});
// Siempre cuenta nueva: así una sesión abierta antes pierde el acceso en el acto.
if (anterior) {
  await db.doc(`usuarios/${anterior.uid}`).delete();
  await auth.deleteUser(anterior.uid);
}
const cuenta = await auth.createUser({ email, password: clave, displayName: 'Administrador' });
await db.doc(`usuarios/${cuenta.uid}`).set({ negocioId: '*', rol: 'admin', usuario: USUARIO_ADMIN, nombre: 'Administrador', email });
console.log(`Listo: entrás a la página principal con el usuario "${USUARIO_ADMIN}".`);
// La conexión con Firebase y el teclado dejan el proceso abierto.
process.exit(0);
