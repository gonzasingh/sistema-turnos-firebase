// El calendario de cada negocio, para sumarlo a Google Calendar con un link privado.
import { randomBytes } from 'node:crypto';
import { ahoraEn, instante, sumarDias } from '../compartido/fechas.js';
import { calendarioIcs, eventoIcs } from '../compartido/ics.js';
import { telefonoLegible } from '../compartido/telefono.js';

const TOKEN = /^[A-Za-z0-9_-]{32}$/;

export function crearCalendario({ db, FieldValue, fallar, direccion }) {
  const urlDe = (token) => `${direccion()}/api/calendario/${token}.ics`;

  async function exigirEquipo(quien, negocioId) {
    const perfil = quien?.uid ? await db.doc(`usuarios/${quien.uid}`).get() : null;
    const datos = perfil?.exists ? perfil.data() : null;
    if (!datos || (datos.negocioId !== negocioId && datos.rol !== 'admin')) throw fallar('permission-denied', 'No tenés acceso a este negocio');
  }

  async function calendarioDelNegocio(d, quien) {
    const negocioId = String(d.negocioId ?? '');
    if (!negocioId || negocioId.includes('/')) throw fallar('invalid-argument', 'Revisá el negocio');
    await exigirEquipo(quien, negocioId);
    const privado = db.doc(`negocios/${negocioId}/privado/calendario`);
    const anterior = (await privado.get()).data()?.token;
    if (anterior && !d.nuevo) return { url: urlDe(anterior) };

    const token = randomBytes(24).toString('base64url');
    await db.doc(`calendarios/${token}`).set({ negocioId, creado: FieldValue.serverTimestamp() });
    await privado.set({ token, creado: FieldValue.serverTimestamp() });
    if (anterior) await db.doc(`calendarios/${anterior}`).delete();
    return { url: urlDe(token) };
  }

  // Devuelve null si el link no existe o se cambió.
  async function armarCalendario(archivo, ahora = new Date()) {
    const token = String(archivo).replace(/\.ics$/, '');
    if (!TOKEN.test(token)) return null;
    const enlace = await db.doc(`calendarios/${token}`).get();
    if (!enlace.exists) return null;
    const snap = await db.doc(`negocios/${enlace.data().negocioId}`).get();
    if (!snap.exists) return null;
    const negocio = { id: snap.id, ...snap.data() };

    const desde = sumarDias(ahoraEn(negocio.zonaHoraria).fecha, -60);
    const turnos = await db.collection(`negocios/${negocio.id}/turnos`).where('fecha', '>=', desde).get();
    const eventos = turnos.docs
      .map((t) => ({ id: t.id, ...t.data() }))
      .filter((t) => t.estado === 'confirmado' || t.estado === 'completado')
      .map((t) => {
        const inicio = instante(t.fecha, t.hora, negocio.zonaHoraria);
        const extra = t.cliente?.extra && negocio.campoExtra ? `\n${negocio.campoExtra.etiqueta}: ${t.cliente.extra}` : '';
        return eventoIcs({
          uid: `${t.id}@sa-turno`,
          inicio,
          fin: new Date(inicio.getTime() + t.duracion * 60000),
          titulo: `${t.servicioNombre} · ${t.cliente?.nombre ?? ''}`,
          detalle: `Con ${t.personaNombre}.\nWhatsApp: ${telefonoLegible(t.cliente?.telefono ?? '')}${extra}`,
          lugar: negocio.direccion,
          ahora
        });
      });
    return calendarioIcs({ nombre: `Turnos de ${negocio.nombre}`, eventos });
  }

  async function borrarCalendario(negocioId) {
    const token = (await db.doc(`negocios/${negocioId}/privado/calendario`).get()).data()?.token;
    if (token) await db.doc(`calendarios/${token}`).delete();
  }

  return { operaciones: { calendarioDelNegocio }, armarCalendario, borrarCalendario };
}
