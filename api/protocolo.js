// El mismo formato que las funciones llamables de Firebase, así la web usa su cliente sin cambios.
const ESTADOS = {
  'invalid-argument': 400,
  'failed-precondition': 400,
  unauthenticated: 401,
  'permission-denied': 403,
  'not-found': 404,
  'already-exists': 409,
  'resource-exhausted': 429,
  internal: 500
};

export const fallar = (codigo, mensaje) => Object.assign(new Error(mensaje), { codigo });

export async function atender({ operaciones, verificarToken, nombre, autorizacion, cuerpo }) {
  try {
    if (!Object.hasOwn(operaciones, nombre)) throw fallar('not-found', 'No existe esa operación');
    let auth = null;
    if (autorizacion) {
      const token = /^Bearer (.+)$/.exec(autorizacion)?.[1];
      auth = token ? await verificarToken(token).catch(() => null) : null;
      if (!auth) throw fallar('unauthenticated', 'Volvé a iniciar sesión');
    }
    return { estado: 200, cuerpo: { result: await operaciones[nombre](cuerpo?.data ?? {}, auth) } };
  } catch (e) {
    const codigo = Object.hasOwn(ESTADOS, e.codigo) ? e.codigo : 'internal';
    if (codigo === 'internal') console.error(nombre, e);
    return {
      estado: ESTADOS[codigo],
      cuerpo: { error: { status: codigo.toUpperCase().replaceAll('-', '_'), message: codigo === 'internal' ? 'INTERNAL' : e.message } }
    };
  }
}
