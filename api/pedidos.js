// Pedidos de turnero que llegan desde la página principal. Los lee solo el administrador.
import { RUBROS_VALIDOS } from '../compartido/negocio.js';
import { PLANES } from '../compartido/planes.js';
import { normalizarTelefono } from '../compartido/telefono.js';

const TOPE = 100;

export function crearPedidos({ db, FieldValue, fallar }) {
  function texto(valor, max, problema) {
    const limpio = String(valor ?? '').trim().replace(/\s+/g, ' ');
    if (!limpio || limpio.length > max) throw fallar('invalid-argument', problema);
    return limpio;
  }

  return {
    async pedirTurnero(d) {
      // Campo invisible en el formulario: si viene con algo, lo llenó un robot.
      if (d.sitio) return { ok: true };
      const nombre = texto(d.nombre, 80, 'Escribí tu nombre');
      const negocio = texto(d.negocio, 80, 'Escribí el nombre de tu negocio');
      const telefono = normalizarTelefono(d.telefono, '54');
      if (!telefono) throw fallar('invalid-argument', 'Revisá el número de WhatsApp');
      const ref = db.collection('pedidos').doc(telefono);
      if (!(await ref.get()).exists && (await db.collection('pedidos').count().get()).data().count >= TOPE) {
        throw fallar('resource-exhausted', 'Estamos con muchos pedidos. Probá de nuevo mañana.');
      }
      await ref.set({
        nombre,
        negocio,
        rubro: RUBROS_VALIDOS.includes(d.rubro) ? d.rubro : 'general',
        telefono,
        plan: Object.hasOwn(PLANES, d.plan) ? d.plan : null,
        mensaje: String(d.mensaje ?? '').trim().slice(0, 300),
        creado: FieldValue.serverTimestamp()
      });
      return { ok: true };
    }
  };
}
