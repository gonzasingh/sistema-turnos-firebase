// Cifra las claves de Gemini y los tokens de Meta antes de guardarlos. CLAVE_CIFRADO vive solo en el servidor.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export function crearCofre(secreto) {
  if (!secreto || secreto.length < 24) throw new Error('Falta CLAVE_CIFRADO (24 caracteres o más)');
  const llave = createHash('sha256').update(secreto).digest();
  return {
    cerrar(texto) {
      const iv = randomBytes(12);
      const cifrador = createCipheriv('aes-256-gcm', llave, iv);
      const datos = Buffer.concat([cifrador.update(texto, 'utf8'), cifrador.final()]);
      return [iv, cifrador.getAuthTag(), datos].map((b) => b.toString('base64')).join('.');
    },
    abrir(guardado) {
      const [iv, sello, datos] = String(guardado)
        .split('.')
        .map((b) => Buffer.from(b, 'base64'));
      const descifrador = createDecipheriv('aes-256-gcm', llave, iv);
      descifrador.setAuthTag(sello);
      return Buffer.concat([descifrador.update(datos), descifrador.final()]).toString('utf8');
    }
  };
}

// Sin CLAVE_CIFRADO el servidor arranca igual: falla recién cuando alguien quiere guardar o leer una clave.
export function cofreDesde(secreto, fallar) {
  if (secreto) return crearCofre(secreto);
  const falta = () => {
    throw fallar('failed-precondition', 'Falta configurar CLAVE_CIFRADO en el servidor');
  };
  return { cerrar: falta, abrir: falta, falta: true };
}

export const crearClaveDe =
  ({ db, cofre }) =>
  async (negocio) => {
    const snap = await db.doc(`negocios/${negocio.id}/privado/gemini`).get();
    if (!snap.exists || !snap.data().clave) throw new Error('Falta cargar la clave de Gemini');
    return cofre.abrir(snap.data().clave);
  };
