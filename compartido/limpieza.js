// Borrar lo que se acumula en el panel: los mensajes enviados, las charlas y los turnos cancelados.
// Las reglas son las mismas para el servidor, la demo y el panel, que muestra cuántos son antes de borrar.
import { HORAS_PERSONA } from './agente.js';
import { pagado } from './cobros.js';
import { enMs } from './planes.js';

const HORA = 3600000;
const DIA = 24 * HORA;
const SIN_SALIR = ['fallido', 'cancelado', 'vencido'];
const TERMINADOS = ['enviado', ...SIN_SALIR];
const LOTE = 200;
const MAX_IDS = 300;

const SE_BORRA = {
  // Uno programado todavía tiene que salir: si se borrara, el cliente se queda sin el recordatorio.
  mensajes: (m) => TERMINADOS.includes(m.estado),
  // Las que no tienen actualizado no se listan: guardan solo lo que necesita el envío.
  chats: (c) => !c.prueba && Boolean(c.actualizado),
  // Si quedó plata en la caja, sacarlo cambiaría los ingresos.
  cancelados: (t) => t.estado === 'cancelado' && !pagado(t) && t.adelanto?.estado !== 'devolviendo'
};

const GRUPOS = {
  mensajes: {
    // vence es la hora del turno. Un mensaje suelto no tiene turno: pasó si salió hace más de un día.
    pasados: (m, ahora) => (enMs(m.vence) ?? (enMs(m.enviadoEn) ?? enMs(m.creado) ?? 0) + DIA) < ahora,
    fallidos: (m) => SIN_SALIR.includes(m.estado),
    todos: () => true
  },
  chats: {
    pasados: (c, ahora) => enMs(c.actualizado) + DIA < ahora,
    todos: () => true
  },
  cancelados: {
    pasados: (t, ahora) => enMs(t.inicio) < ahora,
    todos: () => true
  }
};

export const seBorra = (de, x) => SE_BORRA[de](x);
export const paraBorrar = (de, lista, cuales, ahora = Date.now()) => lista.filter((x) => seBorra(de, x) && GRUPOS[de][cuales](x, ahora));

// Lo único que queda de una charla borrada, y solo mientras hace falta: con ultimoEntrante Meta deja escribirle sin plantilla,
// y con personaDesde el asistente no se mete en una charla que está atendiendo el dueño. null si no hace falta nada.
export function restoDeCharla(c, ahora = Date.now()) {
  const resto = {};
  if ((enMs(c.ultimoEntrante) ?? 0) + DIA > ahora) resto.ultimoEntrante = c.ultimoEntrante;
  if (c.atiende === 'persona' && (enMs(c.personaDesde) ?? 0) + HORAS_PERSONA * HORA > ahora) Object.assign(resto, { atiende: 'persona', personaDesde: c.personaDesde });
  return Object.keys(resto).length ? { telefono: c.telefono, ...resto } : null;
}

const COLECCION = { mensajes: 'mensajes', chats: 'conversaciones', cancelados: 'turnos' };
const NO_SE_PUEDE = {
  mensajes: 'Ese mensaje todavía tiene que salir',
  chats: 'Esa charla ya no está',
  cancelados: 'Ese turno no se puede borrar: solo los cancelados que no dejaron plata en la caja'
};

// borrar({ negocioId, de, ids }) o borrar({ negocioId, de, cuales }). Quien llama ya comprobó que es del equipo.
export function crearLimpieza({ db, Timestamp, fallar }) {
  async function borrarDocs(refs) {
    for (let i = 0; i < refs.length; i += LOTE) {
      const lote = db.batch();
      refs.slice(i, i + LOTE).forEach((ref) => lote.delete(ref));
      await lote.commit();
    }
  }

  // Si el cliente escribe mientras se borra, lo nuevo queda.
  async function borrarCharla(ref, inicio) {
    const viejos = await ref.collection('mensajes').where('creado', '<=', Timestamp.fromMillis(inicio)).get();
    await borrarDocs(viejos.docs.map((d) => d.ref));
    return db.runTransaction(async (tx) => {
      const c = (await tx.get(ref)).data();
      if (!c || enMs(c.actualizado) > inicio) return false;
      const resto = restoDeCharla(c, inicio);
      if (resto) tx.set(ref, resto);
      else tx.delete(ref);
      return true;
    });
  }

  // Con cada documento se va lo que lo nombra. Sin el envío, el "leído" que Meta manda después no busca un mensaje que ya no está;
  // sin el apartado, un aviso repetido de Mercado Pago no vuelve a crear el turno.
  const conLoSuyo = {
    mensajes: (d) => [d.ref, ...(d.data().via === 'meta' && d.data().idExterno ? [db.doc(`envios/${d.data().idExterno}`)] : [])],
    cancelados: (d, base) => [d.ref, base.collection('apartados').doc(d.id)]
  };

  return async function borrar({ negocioId, de, ids = null, cuales = null }) {
    if (!Object.hasOwn(COLECCION, String(de))) throw fallar('invalid-argument', 'Revisá qué querés borrar');
    if (ids ? !ids.length || ids.length > MAX_IDS : !Object.hasOwn(GRUPOS[de], String(cuales))) throw fallar('invalid-argument', 'Elegí qué borrar');
    const inicio = Date.now();
    const base = db.collection('negocios').doc(negocioId);
    const col = base.collection(COLECCION[de]);
    let docs;
    if (ids) docs = (await Promise.all([...new Set(ids)].map((id) => col.doc(id).get()))).filter((d) => d.exists);
    else if (de === 'mensajes') docs = (await col.where('estado', 'in', TERMINADOS).get()).docs;
    else if (de === 'chats') docs = (await col.orderBy('actualizado', 'desc').get()).docs;
    else docs = (await col.where('estado', '==', 'cancelado').get()).docs;

    const elegidos = docs.filter((d) => ids || GRUPOS[de][cuales](d.data(), inicio));
    const suyos = elegidos.filter((d) => seBorra(de, d.data()));
    if (ids && elegidos.length && !suyos.length) throw fallar('failed-precondition', NO_SE_PUEDE[de]);

    let borrados = suyos.length;
    if (de === 'chats') {
      borrados = 0;
      for (let i = 0; i < suyos.length; i += 20) {
        const hechos = await Promise.all(suyos.slice(i, i + 20).map((d) => borrarCharla(d.ref, inicio)));
        borrados += hechos.filter(Boolean).length;
      }
    } else await borrarDocs(suyos.flatMap((d) => conLoSuyo[de](d, base)));
    return { borrados };
  };
}
