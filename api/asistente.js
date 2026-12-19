// Lo que el panel le pide al servidor para el asistente de WhatsApp y la conexión con Meta.
import { verificarClave } from '../compartido/gemini.js';
import { mensajeSuelto, viaDe } from '../compartido/mensajes.js';
import { ID_VALIDO } from '../compartido/negocio.js';
import { permite } from '../compartido/planes.js';

const IMAGEN = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;

// meta es null si el servidor no tiene META_APP_SECRET: sin eso no llegan los mensajes de Meta.
export function crearAsistente({ db, FieldValue, Timestamp, fallar, cofre, agente, meta = null, comprobarClave = verificarClave }) {
  async function exigirEquipo(d, quien) {
    const id = String(d.negocioId ?? '');
    if (!ID_VALIDO.test(id)) throw fallar('invalid-argument', 'Revisá el negocio');
    const perfil = quien?.uid ? await db.doc(`usuarios/${quien.uid}`).get() : null;
    if (!perfil?.exists || (perfil.data().rol !== 'admin' && perfil.data().negocioId !== id)) {
      throw fallar('permission-denied', 'No tenés acceso a este negocio');
    }
    const snap = await db.collection('negocios').doc(id).get();
    if (!snap.exists) throw fallar('not-found', 'No encontramos ese negocio');
    return { id, ...snap.data() };
  }

  async function exigirAsistente(d, quien) {
    const negocio = await exigirEquipo(d, quien);
    if (!permite(negocio, 'agente')) throw fallar('failed-precondition', 'El asistente de WhatsApp viene con el plan Pro');
    return negocio;
  }

  const base = (negocio) => db.collection('negocios').doc(negocio.id);

  // Lo que ya estaba en la cola sale por la vía nueva.
  async function moverPendientes(negocio, via) {
    const snap = await base(negocio).collection('mensajes').where('estado', '==', 'pendiente').get();
    for (let i = 0; i < snap.docs.length; i += 400) {
      const lote = db.batch();
      snap.docs.slice(i, i + 400).forEach((d) => lote.update(d.ref, { via }));
      await lote.commit();
    }
  }

  return {
    async guardarClaveGemini(d, quien) {
      const negocio = await exigirAsistente(d, quien);
      const clave = String(d.clave ?? '').trim();
      if (clave.length < 20 || clave.length > 300 || /\s/.test(clave)) {
        throw fallar('invalid-argument', 'Esa clave no parece completa. Copiala de nuevo desde Google AI Studio.');
      }
      try {
        await comprobarClave(clave);
      } catch (e) {
        throw fallar('failed-precondition', e.message);
      }
      await base(negocio).collection('privado').doc('gemini').set({ clave: cofre.cerrar(clave), actualizado: FieldValue.serverTimestamp() });
      await base(negocio).collection('ajustes').doc('agente').set({ claveCargada: true, terminaEn: clave.slice(-4), ultimoError: null }, { merge: true });
      return { ok: true };
    },

    async quitarClaveGemini(d, quien) {
      const negocio = await exigirEquipo(d, quien);
      await base(negocio).collection('privado').doc('gemini').delete();
      await base(negocio).collection('ajustes').doc('agente').set({ claveCargada: false, terminaEn: '', activo: false }, { merge: true });
      return { ok: true };
    },

    // La charla de prueba del panel: contesta Gemini de verdad, pero no reserva ni manda nada.
    async probarAgente(d, quien) {
      const negocio = await exigirAsistente(d, quien);
      const telefono = `prueba-${quien.uid}`;
      const ref = base(negocio).collection('conversaciones').doc(telefono);
      if (d.reiniciar) {
        await db.recursiveDelete(ref);
        return { mensajes: [] };
      }
      const foto = IMAGEN.exec(d.foto ?? '');
      if (d.foto && (!foto || d.foto.length > 900000)) throw fallar('invalid-argument', 'No pudimos leer esa foto');
      if (!foto && !String(d.texto ?? '').trim()) throw fallar('invalid-argument', 'Escribí un mensaje');
      await ref.set({ atiende: 'agente', personaDesde: null }, { merge: true });
      let r;
      try {
        r = await agente.atender({
          negocioId: negocio.id,
          telefono,
          texto: d.texto,
          adjunto: foto ? { mime: foto[1], datos: foto[2] } : null,
          miniatura: foto ? d.foto : '',
          prueba: true
        });
      } catch (e) {
        throw fallar('failed-precondition', e.message);
      }
      if (r.apagado) throw fallar('failed-precondition', 'Primero conectá Gemini');
      const { atiende, motivo, resumen } = r.ficha ?? {};
      return { mensajes: r.mensajes, ficha: { atiende, motivo, resumen } };
    },

    // Cuando el dueño contesta desde el panel, el asistente se corre de esa charla.
    async responderConversacion(d, quien) {
      const negocio = await exigirAsistente(d, quien);
      const telefono = String(d.telefono ?? '');
      if (!/^\d{8,15}$/.test(telefono)) throw fallar('invalid-argument', 'Revisá el número');
      const texto = String(d.texto ?? '').trim();
      if (!texto || texto.length > 2000) throw fallar('invalid-argument', 'Escribí un mensaje de hasta 2000 letras');
      const ref = base(negocio).collection('conversaciones').doc(telefono);
      if (!(await ref.get()).exists) throw fallar('not-found', 'No encontramos esa conversación');
      const via = viaDe(negocio);
      if (!via) throw fallar('failed-precondition', 'El WhatsApp del negocio no está conectado');
      const cola = mensajeSuelto({ via, tipo: 'chat', telefono, texto, Timestamp, FieldValue });
      if (via === 'meta') {
        if (!meta) throw fallar('failed-precondition', 'La API de Meta no está configurada en el servidor');
        if (!(await meta.ventanaAbierta(negocio.id, telefono))) {
          throw fallar('failed-precondition', 'Pasaron más de 24 horas desde su último mensaje: Meta no deja escribirle hasta que vuelva a escribir.');
        }
        let id;
        try {
          id = await meta.enviarTexto(negocio, telefono, texto);
        } catch (e) {
          throw fallar('failed-precondition', e.message);
        }
        await base(negocio)
          .collection('mensajes')
          .add({ ...cola, estado: 'enviado', modo: 'texto', idExterno: id, enviadoEn: FieldValue.serverTimestamp() });
      } else {
        await base(negocio).collection('mensajes').add(cola);
      }
      await ref.collection('mensajes').doc().set({ de: 'persona', texto, creado: Timestamp.now() });
      await ref.set(
        {
          atiende: 'persona',
          personaDesde: Timestamp.now(),
          motivo: '',
          sinLeer: 0,
          ultimoTexto: texto.slice(0, 200),
          ultimoDe: 'persona',
          actualizado: Timestamp.now()
        },
        { merge: true }
      );
      return { ok: true };
    },

    async conectarMeta(d, quien) {
      const negocio = await exigirEquipo(d, quien);
      if (!meta) throw fallar('failed-precondition', 'La API de Meta no está configurada en el servidor: falta META_APP_SECRET');
      const phoneNumberId = String(d.phoneNumberId ?? '').trim();
      const wabaId = String(d.wabaId ?? '').trim();
      const token = String(d.token ?? '').trim();
      if (!/^\d{6,30}$/.test(phoneNumberId)) throw fallar('invalid-argument', 'El identificador del número son solo dígitos');
      if (!/^\d{6,30}$/.test(wabaId)) throw fallar('invalid-argument', 'El identificador de la cuenta de WhatsApp Business son solo dígitos');
      if (token.length < 40 || /\s/.test(token)) throw fallar('invalid-argument', 'Ese token no parece completo');
      const otro = await db.collection('negocios').where('whatsapp.phoneNumberId', '==', phoneNumberId).limit(2).get();
      if (otro.docs.some((x) => x.id !== negocio.id)) throw fallar('already-exists', 'Ese número ya está conectado a otro turnero');
      let numero;
      try {
        numero = await meta.comprobar(phoneNumberId, token);
      } catch (e) {
        throw fallar('failed-precondition', e.message);
      }
      let avisosA;
      try {
        avisosA = await meta.suscribir(wabaId, phoneNumberId, token);
      } catch (e) {
        throw fallar('failed-precondition', `No pudimos suscribir la cuenta a los avisos. ${e.message}`);
      }
      const tokenVence = await meta.vencimiento(token);
      await base(negocio).collection('privado').doc('meta').set({ token: cofre.cerrar(token), actualizado: FieldValue.serverTimestamp() });
      await base(negocio).update({
        'whatsapp.via': 'meta',
        'whatsapp.phoneNumberId': phoneNumberId,
        'whatsapp.wabaId': wabaId,
        'whatsapp.numeroMeta': numero,
        'whatsapp.avisosA': avisosA,
        'whatsapp.conectado': true,
        'whatsapp.tokenVence': tokenVence,
        'whatsapp.falla': null,
        actualizado: FieldValue.serverTimestamp()
      });
      await moverPendientes(negocio, 'meta');
      return { numero, avisosA, tokenVence };
    },

    async usarWhatsAppWeb(d, quien) {
      const negocio = await exigirEquipo(d, quien);
      if (negocio.whatsapp?.via === 'web') return { ok: true };
      await base(negocio).collection('privado').doc('meta').delete();
      await base(negocio).update({
        'whatsapp.via': 'web',
        'whatsapp.phoneNumberId': '',
        'whatsapp.wabaId': '',
        'whatsapp.numeroMeta': '',
        'whatsapp.conectado': false,
        'whatsapp.falla': null,
        actualizado: FieldValue.serverTimestamp()
      });
      await moverPendientes(negocio, 'web');
      return { ok: true };
    }
  };
}
