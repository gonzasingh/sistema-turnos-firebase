// Lo que el panel le pide al servidor para el asistente de WhatsApp y la conexión con Meta.
import { MAX_IGNORADOS } from '../compartido/agente.js';
import { verificarClave } from '../compartido/gemini.js';
import { mensajeSuelto, viaDe } from '../compartido/mensajes.js';
import { ID_VALIDO } from '../compartido/negocio.js';
import { permite } from '../compartido/planes.js';
import { numeroDeContacto } from '../compartido/telefono.js';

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

  async function estaLibre(negocio, phoneNumberId) {
    const otro = await db.collection('negocios').where('whatsapp.phoneNumberId', '==', phoneNumberId).limit(2).get();
    return otro.docs.every((x) => x.id === negocio.id);
  }

  async function exigirLibre(negocio, phoneNumberId) {
    if (!(await estaLibre(negocio, phoneNumberId))) throw fallar('already-exists', 'Ese número ya está conectado a otro turnero');
  }

  // Meta no siempre dice qué número se eligió: entonces es el que está en la app del celular y no usa otro turnero.
  async function numeroElegido(negocio, numeros, id) {
    if (id) return numeros.find((n) => n.id === id);
    const enCelular = numeros.filter((n) => n.enCelular);
    for (const n of enCelular) if (await estaLibre(negocio, n.id)) return n;
    return enCelular[0] ?? numeros[0];
  }

  async function guardarMeta(negocio, { phoneNumberId, wabaId, token, numero, enCelular }) {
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
      'whatsapp.enCelular': enCelular,
      'whatsapp.avisosA': avisosA,
      'whatsapp.conectado': true,
      'whatsapp.tokenVence': tokenVence,
      'whatsapp.falla': null,
      actualizado: FieldValue.serverTimestamp()
    });
    await moverPendientes(negocio, 'meta');
    return { numero, avisosA, tokenVence, enCelular };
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

    // La familia, los amigos o un proveedor: el asistente no les contesta. Con quitar: true les vuelve a contestar.
    async ignorarContacto(d, quien) {
      const negocio = await exigirAsistente(d, quien);
      const telefono = numeroDeContacto(d.telefono, negocio.pais ?? '54');
      if (!telefono) throw fallar('invalid-argument', 'Revisá el número: va con código de área, y con + y código de país si es de afuera');
      const ref = base(negocio).collection('ajustes').doc('ignorados');
      if (d.quitar) {
        await ref.set({ contactos: { [telefono]: FieldValue.delete() } }, { merge: true });
        return { telefono };
      }
      const contactos = (await ref.get()).data()?.contactos ?? {};
      if (!Object.hasOwn(contactos, telefono) && Object.keys(contactos).length >= MAX_IGNORADOS) {
        throw fallar('failed-precondition', `La lista llega hasta ${MAX_IGNORADOS} contactos. Sacá alguno para sumar otro.`);
      }
      await ref.set({ contactos: { [telefono]: String(d.nombre ?? '').trim().slice(0, 60) } }, { merge: true });
      const charla = base(negocio).collection('conversaciones').doc(telefono);
      if ((await charla.get()).exists) await charla.set({ atiende: 'agente', motivo: '', sinLeer: 0, flujo: null }, { merge: true });
      return { telefono };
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
      await exigirLibre(negocio, phoneNumberId);
      let numero;
      try {
        numero = await meta.comprobar(phoneNumberId, token);
      } catch (e) {
        throw fallar('failed-precondition', e.message);
      }
      return guardarMeta(negocio, { phoneNumberId, wabaId, token, numero, enCelular: false });
    },

    // Para el botón del panel: qué ventana de Meta abrir. Con manual: true se cargan los datos a mano.
    async registroDeMeta(d, quien) {
      await exigirEquipo(d, quien);
      return meta?.registro() ?? { manual: true };
    },

    // El dueño eligió su número en la ventana de Meta. El número sigue en la app WhatsApp Business de su celular.
    async conectarCelular(d, quien) {
      const negocio = await exigirEquipo(d, quien);
      if (!meta?.registro()) throw fallar('failed-precondition', 'La conexión con un botón no está configurada en el servidor');
      const codigo = String(d.codigo ?? '');
      const elegido = { waba: String(d.wabaId ?? ''), numero: String(d.phoneNumberId ?? '') };
      if (!codigo || codigo.length > 2000) throw fallar('invalid-argument', 'Meta no terminó la conexión. Probá de nuevo.');
      if (Object.values(elegido).some((id) => id && !/^\d{6,30}$/.test(id))) throw fallar('invalid-argument', 'Meta devolvió datos que no entendimos. Probá de nuevo.');
      let token;
      let wabaId;
      let numeros;
      try {
        token = await meta.canjear(codigo);
        wabaId = elegido.waba || (await meta.cuentasDe(token))[0];
        numeros = wabaId ? await meta.numerosDe(wabaId, token) : [];
      } catch (e) {
        throw fallar('failed-precondition', e.message);
      }
      const numero = await numeroElegido(negocio, numeros, elegido.numero);
      if (!numero) throw fallar('failed-precondition', 'Meta no nos pasó ningún número. Volvé a intentar y llegá hasta el final de la ventana.');
      if (!numero.enCelular && !numero.enApi) {
        throw fallar('failed-precondition', 'Ese número no quedó unido a la app WhatsApp Business del celular. Volvé a intentar y elegí la opción de conectar tu app WhatsApp Business.');
      }
      await exigirLibre(negocio, numero.id);
      return guardarMeta(negocio, { phoneNumberId: numero.id, wabaId, token, numero: numero.numero, enCelular: numero.enCelular });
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
        'whatsapp.enCelular': false,
        'whatsapp.conectado': false,
        'whatsapp.falla': null,
        actualizado: FieldValue.serverTimestamp()
      });
      await moverPendientes(negocio, 'web');
      return { ok: true };
    }
  };
}
