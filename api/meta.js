// La API oficial de WhatsApp (Meta), con el número y el token de cada negocio. El token se guarda cifrado.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { REINTENTOS, SIN_TEXTO, enviaAviso, proximaEspera } from '../compartido/mensajes.js';
import { normalizarTelefono } from '../compartido/telefono.js';

const VENTANA_MS = 23.5 * 3600000;
const TRABADO_MS = 10 * 60000;
// Errores que no se arreglan mandando el mensaje de otra forma: el token, los permisos, el límite de envíos o la ventana de 24 h.
const SIN_ARREGLO = new Set([10, 190, 200, 368, 130429, 131031, 131047, 131048, 131056, 80007]);

export const firmaValida = (cuerpo, firma, secreto) => {
  if (!secreto || typeof firma !== 'string' || !Buffer.isBuffer(cuerpo)) return false;
  const esperada = Buffer.from(`sha256=${createHmac('sha256', secreto).update(cuerpo).digest('hex')}`);
  const recibida = Buffer.from(firma);
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida);
};

const textoDe = (m) =>
  m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? m.image?.caption ?? '';

// tokenGlobal es para quien tiene una sola app de Meta para todos los negocios (META_TOKEN).
// encabezado(negocio) devuelve la dirección pública del logo para arriba de los mensajes con botón, o null.
// appId y configId son de la app de Meta de la plataforma: con los dos, cada dueño conecta su número con un botón.
export function crearMeta({ db, FieldValue, Timestamp, cofre, pedir = fetch, appId = '', configId = '', appSecret = '', tokenGlobal = '', version = 'v24.0', ahora = Date.now, encabezado = () => null }) {
  const BASE = `https://graph.facebook.com/${version}`;
  const negocioRef = (negocio) => db.collection('negocios').doc(negocio.id);

  async function llamar(ruta, token, opciones = {}) {
    const respuesta = await pedir(`${BASE}/${ruta}`, { ...opciones, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...opciones.headers } });
    const json = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      const e = json.error ?? {};
      const detalle = e.error_data?.details ?? e.message ?? `error ${respuesta.status}`;
      throw Object.assign(new Error(`Meta respondió${e.code ? ` (#${e.code})` : ''}: ${detalle}`), { codigo: e.code });
    }
    return json;
  }

  async function tokenDe(negocio) {
    const snap = await negocioRef(negocio).collection('privado').doc('meta').get();
    if (snap.exists && snap.data().token) return cofre.abrir(snap.data().token);
    if (tokenGlobal) return tokenGlobal;
    throw Object.assign(new Error('Falta conectar el número con la API de Meta'), { definitivo: true });
  }

  // A los celulares de Argentina Meta a veces los conoce sin el 9: si rechaza el número, se prueba así.
  async function mandar(negocio, telefono, cuerpo) {
    const numero = negocio.whatsapp?.phoneNumberId;
    if (!numero) throw Object.assign(new Error('Falta el identificador del número de Meta'), { definitivo: true });
    const token = await tokenDe(negocio);
    const enviar = (a) =>
      llamar(`${numero}/messages`, token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: a, ...cuerpo })
      });
    try {
      return (await enviar(telefono)).messages?.[0]?.id ?? null;
    } catch (e) {
      const sinNueve = /^549\d{10}$/.test(telefono) && `54${telefono.slice(3)}`;
      if (e.codigo !== 131030 || !sinNueve) throw e;
      return (await enviar(sinNueve)).messages?.[0]?.id ?? null;
    }
  }

  const anotarFalla = (negocio, e) =>
    negocioRef(negocio)
      .update({ 'whatsapp.falla': { mensaje: String(e.message).slice(0, 300), codigo: e.codigo ?? null, en: FieldValue.serverTimestamp() } })
      .catch(() => {});

  async function limpiarFalla(negocio) {
    if (!negocio.whatsapp?.falla) return;
    negocio.whatsapp.falla = null;
    await negocioRef(negocio)
      .update({ 'whatsapp.falla': null })
      .catch(() => {});
  }

  async function enviarTexto(negocio, telefono, texto) {
    try {
      const id = await mandar(negocio, telefono, { type: 'text', text: { body: texto, preview_url: true } });
      await limpiarFalla(negocio);
      return id;
    } catch (e) {
      await anotarFalla(negocio, e);
      throw e;
    }
  }

  async function ventanaAbierta(negocioId, telefono) {
    const snap = await db.doc(`negocios/${negocioId}/conversaciones/${telefono}`).get();
    const ultimo = snap.exists ? snap.data().ultimoEntrante?.toMillis?.() : 0;
    return Boolean(ultimo) && ahora() - ultimo < VENTANA_MS;
  }

  // El link al turno va en un botón con el nombre del negocio y, si hay logo, el logo arriba.
  const conBoton = (boton, imagen) => ({
    type: 'interactive',
    interactive: {
      type: 'cta_url',
      ...(imagen ? { header: { type: 'image', image: { link: imagen } } } : {}),
      body: { text: boton.cuerpo.slice(0, 1024) },
      action: { name: 'cta_url', parameters: { display_text: boton.texto.slice(0, 20), url: boton.url } }
    }
  });

  // De la forma más completa a la más simple: si Meta rechaza una, se prueba la siguiente.
  function formasDe(negocio, msj) {
    const formas = [];
    if (msj.boton?.url && !msj.sinBoton) {
      const imagen = encabezado(negocio);
      if (imagen) formas.push({ modo: 'boton', cuerpo: conBoton(msj.boton, imagen) });
      formas.push({ modo: 'boton', cuerpo: conBoton(msj.boton, null) });
    }
    formas.push({ modo: 'texto', cuerpo: { type: 'text', text: { body: msj.texto, preview_url: true } } });
    return formas;
  }

  // Si el cliente escribió en las últimas 24 h sale con el botón (o como texto); si no, con la plantilla aprobada.
  async function enviarAviso(negocio, msj) {
    const abierta = await ventanaAbierta(negocio.id, msj.telefono);
    if (abierta || !msj.plantilla) {
      if (!abierta) throw Object.assign(new Error('Pasaron más de 24 h desde el último mensaje de esa persona y este mensaje no tiene plantilla'), { definitivo: true });
      const formas = formasDe(negocio, msj);
      for (const [i, { modo, cuerpo }] of formas.entries()) {
        try {
          return { id: await mandar(negocio, msj.telefono, cuerpo), modo };
        } catch (e) {
          if (i === formas.length - 1 || e.definitivo || SIN_ARREGLO.has(e.codigo)) throw e;
          console.warn('meta', modo, e.message);
        }
      }
    }
    const id = await mandar(negocio, msj.telefono, {
      type: 'template',
      template: {
        name: msj.plantilla.nombre,
        language: { code: msj.plantilla.idioma },
        components: [{ type: 'body', parameters: msj.plantilla.parametros.map((t) => ({ type: 'text', text: String(t ?? '').replace(/\s+/g, ' ') || '-' })) }]
      }
    });
    return { id, modo: 'plantilla' };
  }

  async function tomar(ref) {
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists || snap.data().estado !== 'pendiente') return null;
      tx.update(ref, { estado: 'enviando', tomadoEn: FieldValue.serverTimestamp() });
      return snap.data();
    });
  }

  async function falloDeEnvio(ref, previos, error, definitivo = false) {
    const intentos = previos + 1;
    if (definitivo || intentos > REINTENTOS) {
      await ref.update({ estado: 'fallido', intentos, error, falloEn: FieldValue.serverTimestamp() });
      return;
    }
    await ref.update({ estado: 'pendiente', intentos, error, proximoIntento: Timestamp.fromMillis(ahora() + proximaEspera(intentos) * 60000) });
  }

  // Un documento de negocios/{id}/mensajes con via "meta".
  async function procesarMensaje(ref, negocio) {
    const msj = await tomar(ref);
    if (!msj) return;
    if (msj.via !== 'meta') {
      await ref.update({ estado: 'pendiente' });
      return;
    }
    const sinVencimiento = ['cancelacion', 'respuesta', 'chat', 'equipo'].includes(msj.tipo);
    if (!sinVencimiento && msj.vence && msj.vence.toMillis() < ahora()) {
      await ref.update({ estado: 'vencido' });
      return;
    }
    if (!enviaAviso(negocio, msj.tipo)) {
      await ref.update({ estado: 'cancelado', error: 'Aviso apagado' });
      return;
    }
    try {
      const { id, modo } = await enviarAviso(negocio, msj);
      await ref.update({ estado: 'enviado', enviadoEn: FieldValue.serverTimestamp(), idExterno: id, modo, error: null });
      if (id) await db.doc(`envios/${id}`).set({ ruta: ref.path, creado: FieldValue.serverTimestamp() });
      await limpiarFalla(negocio);
    } catch (e) {
      if (!e.definitivo) await anotarFalla(negocio, e);
      await falloDeEnvio(ref, msj.intentos ?? 0, String(e.message ?? e).slice(0, 300), e.definitivo);
    }
  }

  // Lo que quedó listo para salir de una persona o de un turno: después de reservar o de contestar en el chat.
  async function despachar(negocio, { telefono, turnoId }) {
    if (negocio.whatsapp?.via !== 'meta') return 0;
    const [campo, valor] = turnoId ? ['turnoId', turnoId] : ['telefono', telefono];
    const snap = await negocioRef(negocio).collection('mensajes').where(campo, '==', valor).where('estado', '==', 'pendiente').get();
    const listos = snap.docs
      .filter((d) => d.data().via === 'meta' && d.data().proximoIntento.toMillis() <= ahora())
      .sort((a, b) => a.data().proximoIntento.toMillis() - b.data().proximoIntento.toMillis());
    for (const doc of listos) await procesarMensaje(doc.ref, negocio);
    return listos.length;
  }

  // Lo que corre cada 15 minutos: recordatorios y reintentos de todos los negocios.
  async function despacharVencidos() {
    const trabados = await db
      .collectionGroup('mensajes')
      .where('estado', '==', 'enviando')
      .where('tomadoEn', '<', Timestamp.fromMillis(ahora() - TRABADO_MS))
      .limit(50)
      .get();
    await Promise.all(trabados.docs.map((d) => d.ref.update({ estado: 'pendiente' })));

    const snap = await db
      .collectionGroup('mensajes')
      .where('via', '==', 'meta')
      .where('estado', '==', 'pendiente')
      .where('proximoIntento', '<=', Timestamp.fromMillis(ahora()))
      .orderBy('proximoIntento')
      .limit(200)
      .get();
    const negocios = new Map();
    let hechos = 0;
    for (const doc of snap.docs) {
      const id = doc.ref.parent.parent.id;
      if (!negocios.has(id)) {
        const n = await db.collection('negocios').doc(id).get();
        negocios.set(id, n.exists ? { id, ...n.data() } : null);
      }
      const negocio = negocios.get(id);
      if (!negocio) continue;
      try {
        await procesarMensaje(doc.ref, negocio);
        hechos += 1;
      } catch (e) {
        console.error('aviso', doc.ref.path, e);
      }
    }
    return hechos;
  }

  async function actualizarEstado(s) {
    const envio = await db.doc(`envios/${s.id}`).get();
    if (!envio.exists) return;
    const ref = db.doc(envio.data().ruta);
    const msj = (await ref.get()).data();
    // Lo borraron desde el panel.
    if (!msj) return;
    if (s.status === 'failed') {
      const error = s.errors?.map((e) => `${e.code}: ${e.error_data?.details ?? e.title}`).join(' | ') ?? 'Meta no pudo entregarlo';
      // El mensaje con botón puede fallar después (por ejemplo, si Meta no pudo bajar el logo): sale una vez más como texto.
      if (msj.modo === 'boton' && !msj.sinBoton && !SIN_ARREGLO.has(s.errors?.[0]?.code)) {
        await ref.update({ estado: 'pendiente', sinBoton: true, error, proximoIntento: Timestamp.fromMillis(ahora()) });
        const n = await ref.parent.parent.get();
        if (n.exists) await procesarMensaje(ref, { id: n.id, ...n.data() });
        return;
      }
      await ref.update({ estado: 'fallido', error });
      await anotarFalla({ id: ref.parent.parent.id, whatsapp: {} }, { message: error, codigo: s.errors?.[0]?.code });
      return;
    }
    if (s.status === 'delivered') await ref.update({ entregadoEn: FieldValue.serverTimestamp() });
    if (s.status === 'read') await ref.update({ leidoEn: FieldValue.serverTimestamp() });
  }

  async function vencimiento(token) {
    if (!appSecret) return null;
    try {
      const { id } = await llamar('app', token);
      const { data } = await llamar(`debug_token?input_token=${encodeURIComponent(token)}`, `${id}|${appSecret}`);
      const vence = Number(data?.expires_at);
      return Number.isFinite(vence) && vence > 0 ? vence * 1000 : null;
    } catch {
      return null;
    }
  }

  // Lo que necesita la ventana de Meta para abrirse en el panel. null si la plataforma no la tiene configurada.
  const registro = () => (appId && configId && appSecret ? { appId, configId, version } : null);

  // El código que devuelve la ventana de Meta dura 30 segundos y sirve una sola vez.
  async function canjear(codigo) {
    const datos = new URLSearchParams({ client_id: appId, client_secret: appSecret, code: codigo });
    const { access_token: token } = await llamar(`oauth/access_token?${datos}`, '');
    if (!token) throw new Error('Meta no devolvió el permiso');
    return token;
  }

  // Las cuentas de WhatsApp Business a las que da acceso ese permiso.
  async function cuentasDe(token) {
    const { data } = await llamar(`debug_token?input_token=${encodeURIComponent(token)}`, `${appId}|${appSecret}`);
    return (data?.granular_scopes ?? []).filter((s) => s.scope === 'whatsapp_business_management').flatMap((s) => s.target_ids ?? []);
  }

  async function numerosDe(wabaId, token) {
    const { data = [] } = await llamar(`${wabaId}/phone_numbers?fields=id,display_phone_number,is_on_biz_app,platform_type`, token);
    return data.map((n) => ({ id: String(n.id), numero: n.display_phone_number ?? '', enCelular: n.is_on_biz_app === true, enApi: n.platform_type === 'CLOUD_API' }));
  }

  async function comprobar(phoneNumberId, token) {
    const { display_phone_number: numero } = await llamar(`${phoneNumberId}?fields=display_phone_number`, token);
    return numero ?? '';
  }

  // Suscribe la cuenta a los avisos de la app y devuelve a qué dirección los manda Meta.
  async function suscribir(wabaId, phoneNumberId, token) {
    await llamar(`${wabaId}/subscribed_apps`, token, { method: 'POST' });
    const r = await llamar(`${phoneNumberId}?fields=webhook_configuration`, token).catch(() => null);
    const destino = r?.webhook_configuration ?? {};
    return destino.phone_number ?? destino.whatsapp_business_account ?? destino.application ?? '';
  }

  async function bajarArchivo(negocio, id) {
    const token = await tokenDe(negocio);
    const { url, mime_type: mime } = await llamar(id, token);
    const respuesta = await pedir(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!respuesta.ok) throw new Error('No se pudo bajar el archivo');
    return { mime: String(mime).split(';')[0], datos: Buffer.from(await respuesta.arrayBuffer()).toString('base64') };
  }

  // El dueño desconectó el número desde la app del celular, cambió de teléfono o lo volvió a conectar.
  async function cambioDeCuenta(entrada, { event, waba_info: cuenta }) {
    const conectado = event === 'ACCOUNT_RECONNECTED';
    if (!conectado && event !== 'PARTNER_REMOVED' && event !== 'ACCOUNT_OFFBOARDED') return null;
    for (const wabaId of new Set([cuenta?.waba_id, entrada.id].filter(Boolean).map(String))) {
      const snap = await db.collection('negocios').where('whatsapp.wabaId', '==', wabaId).get();
      const suyos = snap.docs.filter((d) => d.data().whatsapp.via === 'meta' && d.data().whatsapp.enCelular);
      for (const d of suyos) await d.ref.update({ 'whatsapp.conectado': conectado, 'whatsapp.falla': null });
      if (suyos.length) return `${suyos.map((d) => d.id).join(', ')}: ${conectado ? 'se volvió a conectar' : 'se desconectó'} desde el celular`;
    }
    return null;
  }

  // Lo que el dueño contestó desde la app del celular. Las ediciones y los borrados no cuentan como un mensaje.
  async function anotarEco(negocio, m, escribioElNegocio) {
    const texto = textoDe(m) || SIN_TEXTO[m.type];
    if (!m.to || !texto) return null;
    const quien = await escribioElNegocio(negocio, {
      telefono: normalizarTelefono(m.to, negocio.pais ?? '54') || m.to,
      texto,
      enviado: Number(m.timestamp) * 1000 || ahora()
    });
    if (quien === 'ignorado') return null;
    return quien === 'persona' ? `Una persona de ${negocio.id} contestó desde el celular` : `Salió un mensaje automático de la app de ${negocio.id}`;
  }

  // atenderEntrante(negocio, { telefono, destino, nombre, texto, adjunto }) contesta y devuelve un resumen para el registro.
  // escribioElNegocio(negocio, { telefono, texto, enviado }) es la del asistente.
  async function recibir(cuerpo, atenderEntrante, escribioElNegocio = async () => null) {
    let resultado = null;
    const cambios = (cuerpo.entry ?? []).flatMap((e) => (e.changes ?? []).map((c) => ({ entrada: e, campo: c.field, valor: c.value ?? {} })));
    for (const { entrada, campo, valor } of cambios) {
      if (campo === 'account_update') {
        resultado = (await cambioDeCuenta(entrada, valor)) ?? resultado;
        continue;
      }
      const { metadata, contacts = [], messages = [], message_echoes: ecos = [], statuses = [] } = valor;
      for (const s of statuses) await actualizarEstado(s).catch((e) => console.error('estado', e));
      if (messages.length + ecos.length === 0) continue;
      const snap = await db.collection('negocios').where('whatsapp.phoneNumberId', '==', metadata?.phone_number_id ?? '').limit(1).get();
      if (snap.empty) {
        resultado = `Llegó un mensaje al número ${metadata?.phone_number_id ?? ''}, pero ningún negocio lo tiene conectado`;
        continue;
      }
      const negocio = { id: snap.docs[0].id, ...snap.docs[0].data() };
      // Meta puede mandar el mismo aviso más de una vez.
      const esNuevo = (m) =>
        negocioRef(negocio)
          .collection('recibidos')
          .doc(String(m.id).replaceAll('/', '_'))
          .create({ creado: FieldValue.serverTimestamp() })
          .then(
            () => true,
            () => false
          );
      for (const m of ecos) {
        if (await esNuevo(m)) resultado = (await anotarEco(negocio, m, escribioElNegocio)) ?? resultado;
      }
      for (const m of messages) {
        if (!(await esNuevo(m))) continue;
        const archivo = m.image?.id ?? m.audio?.id;
        const adjunto = archivo ? await bajarArchivo(negocio, archivo).catch(() => null) : null;
        const texto = textoDe(m) || (adjunto ? '' : `[${m.type}]`);
        resultado = await atenderEntrante(negocio, {
          telefono: normalizarTelefono(m.from, negocio.pais ?? '54') || m.from,
          destino: m.from,
          nombre: contacts.find((c) => c.wa_id === m.from)?.profile?.name ?? '',
          texto,
          adjunto
        });
      }
    }
    return resultado;
  }

  return { enviarTexto, procesarMensaje, despachar, despacharVencidos, registro, canjear, cuentasDe, numerosDe, comprobar, suscribir, vencimiento, recibir, ventanaAbierta };
}
