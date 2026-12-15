// Alta y baja de turneros y de sus accesos. Todo pide la cuenta del administrador.
import { CLAVE_MINIMA, ID_VALIDO, IDS_RESERVADOS, RUBROS_VALIDOS, USUARIO_ADMIN, USUARIO_VALIDO, correoDe, idDesde, nuevoNegocio } from '../compartido/negocio.js';
import { PLANES_VALIDOS } from '../compartido/planes.js';
import { SUGERIDOS } from '../compartido/sugeridos.js';

export function crearAdministracion({ db, auth, FieldValue, fallar }) {
  async function exigirAdmin(quien) {
    const perfil = quien?.uid ? await db.doc(`usuarios/${quien.uid}`).get() : null;
    if (!perfil?.exists || perfil.data().rol !== 'admin') throw fallar('permission-denied', 'Solo el administrador puede hacer esto');
  }

  function acceso(d) {
    const usuario = String(d.usuario ?? '').trim().toLowerCase();
    if (!USUARIO_VALIDO.test(usuario) || usuario === USUARIO_ADMIN) {
      throw fallar('invalid-argument', 'El usuario lleva de 3 a 30 letras, números, puntos o guiones');
    }
    const clave = String(d.clave ?? '');
    if (clave.length < CLAVE_MINIMA || clave.length > 100) throw fallar('invalid-argument', `La clave tiene que tener al menos ${CLAVE_MINIMA} caracteres`);
    return { usuario, clave };
  }

  async function negocioExistente(id) {
    const limpio = String(id ?? '');
    if (!ID_VALIDO.test(limpio)) throw fallar('invalid-argument', 'Revisá el negocio');
    const snap = await db.collection('negocios').doc(limpio).get();
    if (!snap.exists) throw fallar('not-found', 'No encontramos ese negocio');
    return { id: limpio, ...snap.data() };
  }

  const cuentaDe = (email) =>
    auth.getUserByEmail(email).catch((e) => {
      if (e.code === 'auth/user-not-found') return null;
      throw e;
    });

  // Deja a ese usuario como dueño del negocio; falla si ya es de otro.
  async function darAcceso(negocioId, { usuario, clave }, nombre) {
    const email = correoDe(usuario);
    const anterior = await cuentaDe(email);
    if (anterior) {
      const perfil = await db.doc(`usuarios/${anterior.uid}`).get();
      if (perfil.exists && perfil.data().negocioId !== negocioId) throw fallar('already-exists', 'Ese usuario ya está en uso. Elegí otro.');
      // Siempre cuenta nueva: cambiar la clave dejaría entrar hasta una hora a una sesión abierta antes,
      // incluida la de alguien que se hubiera registrado por fuera con ese usuario.
      await db.doc(`usuarios/${anterior.uid}`).delete();
      await auth.deleteUser(anterior.uid);
    }
    const cuenta = await auth.createUser({ email, password: clave, displayName: nombre });
    await db.doc(`usuarios/${cuenta.uid}`).set({ negocioId, nombre, usuario, email, rol: 'dueño' });
    return cuenta.uid;
  }

  async function duenios(negocioId) {
    const snap = await db.collection('usuarios').where('negocioId', '==', negocioId).get();
    return snap.docs.filter((d) => d.data().rol !== 'admin');
  }

  async function quitarAccesos(lista) {
    for (const d of lista) {
      await d.ref.delete();
      await auth.deleteUser(d.id).catch((e) => {
        if (e.code !== 'auth/user-not-found') throw e;
      });
    }
  }

  return {
    async crearNegocio(d, quien) {
      await exigirAdmin(quien);
      const id = String(d.negocioId ?? '').trim().toLowerCase();
      if (!ID_VALIDO.test(id) || IDS_RESERVADOS.includes(id)) throw fallar('invalid-argument', 'El link lleva de 3 a 40 letras, números y guiones');
      const nombre = String(d.nombre ?? '').trim().replace(/\s+/g, ' ');
      if (!nombre || nombre.length > 80) throw fallar('invalid-argument', 'Escribí el nombre del negocio (hasta 80 letras)');
      const rubro = RUBROS_VALIDOS.includes(d.rubro) ? d.rubro : 'general';
      const plan = PLANES_VALIDOS.includes(d.plan) ? d.plan : 'prueba';
      const datos = acceso(d);
      const ref = db.collection('negocios').doc(id);
      if ((await ref.get()).exists) throw fallar('already-exists', 'Ya hay un turnero con ese link');
      await darAcceso(id, datos, nombre);
      const alta = db.batch();
      alta.create(ref, { ...nuevoNegocio({ id, nombre, rubro, plan }), creado: FieldValue.serverTimestamp() });
      SUGERIDOS[rubro].forEach((s, orden) => alta.set(ref.collection('servicios').doc(idDesde(s.nombre)), { ...s, precio: null, activo: true, orden }));
      await alta.commit();
      return { negocioId: id, usuario: datos.usuario };
    },

    async definirAcceso(d, quien) {
      await exigirAdmin(quien);
      const negocio = await negocioExistente(d.negocioId);
      const datos = acceso(d);
      const anteriores = await duenios(negocio.id);
      const uid = await darAcceso(negocio.id, datos, negocio.nombre);
      await quitarAccesos(anteriores.filter((x) => x.id !== uid));
      return { usuario: datos.usuario };
    },

    async eliminarNegocio(d, quien) {
      await exigirAdmin(quien);
      const negocio = await negocioExistente(d.negocioId);
      if (d.confirmacion !== negocio.id) throw fallar('failed-precondition', `Para confirmar escribí ${negocio.id}`);
      await quitarAccesos(await duenios(negocio.id));
      const calendario = (await db.doc(`negocios/${negocio.id}/privado/calendario`).get()).data()?.token;
      if (calendario) await db.doc(`calendarios/${calendario}`).delete();
      await db.recursiveDelete(db.collection('negocios').doc(negocio.id));
      return { ok: true };
    }
  };
}
