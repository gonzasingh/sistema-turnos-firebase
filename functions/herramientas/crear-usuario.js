import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const [email, clave, negocioId, ...resto] = process.argv.slice(2);
if (!email || !clave || !negocioId) {
  console.log('Uso: node herramientas/crear-usuario.js email clave negocioId [nombre]');
  process.exit(1);
}

initializeApp();
const auth = getAuth();
const nombre = resto.join(' ') || email.split('@')[0];
let usuario;
try {
  usuario = await auth.getUserByEmail(email);
  await auth.updateUser(usuario.uid, { password: clave });
} catch {
  usuario = await auth.createUser({ email, password: clave, displayName: nombre });
}
await getFirestore().doc(`usuarios/${usuario.uid}`).set({ negocioId, nombre, email, rol: 'dueño' }, { merge: true });
console.log(`Listo: ${email} entra al panel de ${negocioId}`);
