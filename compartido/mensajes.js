import { aHora, fechaLarga, fechaRelativa } from './fechas.js';
import { permite, precioTexto } from './planes.js';

export const REINTENTOS = 5;
export const ESPERAS_MIN = [1, 5, 15, 30, 60];

export const TIPOS = {
  confirmacion: 'Confirmación',
  recordatorio24: 'Recordatorio 24 h',
  recordatorio2: 'Recordatorio 2 h',
  cambio: 'Cambio de turno',
  cancelacion: 'Cancelación',
  respuesta: 'Respuesta automática',
  chat: 'Respuesta desde el panel',
  equipo: 'Aviso al equipo'
};

// Los que escribe una persona o el asistente para el equipo: no se apagan con los avisos.
export const SIN_INTERRUPTOR = ['chat', 'equipo'];

// Los avisos que el negocio puede apagar. Sin nada guardado, salen todos.
export const AVISOS = ['confirmacion', 'recordatorio24', 'recordatorio2', 'cambio', 'cancelacion', 'respuesta'];
export const LARGO_TEXTO = 600;
export const VARIABLES = ['nombre', 'fecha', 'hora', 'servicio', 'profesional', 'negocio', 'direccion', 'link'];

export function avisosDe(negocio) {
  const guardado = negocio?.avisos ?? {};
  return {
    activos: guardado.activos !== false,
    ...Object.fromEntries(AVISOS.map((tipo) => [tipo, guardado[tipo] !== false])),
    textos: guardado.textos ?? {}
  };
}

// Lo que el negocio apagó y lo que su plan no trae.
export function enPlan(negocio, tipo) {
  if (tipo === 'recordatorio24' || tipo === 'recordatorio2') return permite(negocio, 'recordatorios');
  if (tipo === 'respuesta') return permite(negocio, 'chat');
  return true;
}

export function enviaAviso(negocio, tipo) {
  if (SIN_INTERRUPTOR.includes(tipo)) return true;
  const avisos = avisosDe(negocio);
  return avisos.activos && avisos[tipo] !== false && enPlan(negocio, tipo);
}

// Lo que se anota en la charla cuando el mensaje no trae texto.
export const SIN_TEXTO = {
  audio: 'Mandó un audio',
  image: 'Mandó una foto',
  video: 'Mandó un video',
  document: 'Mandó un archivo',
  location: 'Mandó una ubicación',
  sticker: 'Mandó un sticker',
  contact: 'Mandó un contacto',
  contacts: 'Mandó un contacto'
};

// Por dónde salen los mensajes. Con WhatsApp Web sin vincular no salen: no se guardan para mandarlos todos juntos después.
export function viaDe(negocio) {
  const { via, conectado, enCelular } = negocio?.whatsapp ?? {};
  // enCelular: el número también está en la app WhatsApp Business, y desde ahí el dueño lo puede desconectar.
  if (via === 'meta') return enCelular && conectado === false ? null : 'meta';
  return via === 'web' && conectado !== false ? 'web' : null;
}

export function saleAviso(negocio, tipo) {
  return viaDe(negocio) !== null && enviaAviso(negocio, tipo);
}

export const PLANTILLAS = {
  confirmacion: {
    nombre: 'turno_confirmado',
    texto: 'Hola {{1}}, tu turno en {{2}} quedó confirmado para el {{3}} a las {{4}} ({{5}}). Si necesitás cambiarlo o cancelarlo, entrá a {{6}} y lo hacés en un minuto.'
  },
  recordatorio: {
    nombre: 'turno_recordatorio',
    texto: 'Hola {{1}}, te recordamos tu turno en {{2}}: {{3}} a las {{4}} ({{5}}). Si no podés venir, cambialo o cancelalo en {{6}} así le damos el lugar a otra persona.'
  },
  cambio: {
    nombre: 'turno_modificado',
    texto: 'Hola {{1}}, tu turno en {{2}} ahora es el {{3}} a las {{4}} ({{5}}). Podés ver el detalle en {{6}} cuando quieras.'
  },
  cancelacion: {
    nombre: 'turno_cancelado',
    texto: 'Hola {{1}}, cancelamos tu turno en {{2}} del {{3}} a las {{4}}. Cuando quieras sacar otro, entrá a {{5}} y elegí el horario que te quede bien.'
  }
};

export function plantillaDe(tipo) {
  if (tipo === 'recordatorio24' || tipo === 'recordatorio2') return PLANTILLAS.recordatorio;
  return PLANTILLAS[tipo] ?? null;
}

function primerNombre(nombre) {
  return String(nombre ?? '').trim().split(/\s+/)[0] || 'hola';
}

function detalle(turno) {
  return `${turno.servicioNombre} con ${turno.personaNombre}`;
}

function conTextoPropio(propio, { nombre, hora, cuando, negocio, turno, link }) {
  const valores = {
    nombre,
    fecha: cuando,
    hora,
    servicio: turno.servicioNombre,
    profesional: turno.personaNombre,
    negocio: negocio.nombre,
    direccion: negocio.direccion ?? '',
    link: link ?? ''
  };
  return propio.replace(/\{(\w+)\}/g, (todo, clave) => valores[clave] ?? todo).trim();
}

// WhatsApp no deja poner más de 20 letras en un botón: si el nombre no entra, se corta en una palabra entera.
export const LARGO_BOTON = 20;
const SUELTAS = /\s+(de|del|la|las|el|los|y|e|en|&|-|\||·)$/i;

export function textoDeBoton(nombre) {
  const limpio = String(nombre ?? '').replace(/\s+/g, ' ').trim();
  if (limpio.length <= LARGO_BOTON) return limpio || 'Ver mi turno';
  let corto = '';
  for (const palabra of limpio.split(' ')) {
    const junto = corto ? `${corto} ${palabra}` : palabra;
    if (junto.length > LARGO_BOTON) break;
    corto = junto;
  }
  while (SUELTAS.test(corto)) corto = corto.replace(SUELTAS, '');
  return corto.length >= 3 ? corto : 'Ver mi turno';
}

// texto: el mensaje con el link a la vista. boton: lo mismo sin el link, para mandarlo con un botón que lleva el nombre del negocio.
// La seña que ya pagó por Mercado Pago, o la que se le devuelve al cancelar.
function lineaDelAdelanto(turno) {
  const a = turno.adelanto;
  if (a?.estado !== 'pagado') return '';
  return `\n💳 ${a.tipo === 'total' ? 'Ya está pagado' : 'Seña pagada'}: ${precioTexto(a.monto)}`;
}

export function armarMensaje(tipo, { negocio, turno, link, linkReservas, linkMapa, hoy }) {
  const nombre = primerNombre(turno.cliente?.nombre);
  const hora = aHora(turno.hora);
  const cuando = tipo === 'recordatorio2' ? 'hoy' : fechaLarga(turno.fecha);
  const cuandoRel = hoy ? fechaRelativa(turno.fecha, hoy) : cuando;
  const lugar = negocio.direccion ? `\n📍 ${negocio.direccion}${linkMapa ? `\n${linkMapa}` : ''}` : '';
  let cuerpo;
  let invitacion = null;
  let destino = link;
  let junto = false;
  let porChat;
  let parametros;
  switch (tipo) {
    case 'confirmacion':
      cuerpo = `¡Listo, ${nombre}! Tu turno en *${negocio.nombre}* quedó confirmado.\n\n🗓️ ${cuandoRel} a las ${hora}\n${detalle(turno)}${lineaDelAdelanto(turno)}${lugar}`;
      invitacion = 'Para cambiarlo o cancelarlo:';
      porChat = 'Si no podés venir, escribí *cancelar*.';
      parametros = [nombre, negocio.nombre, fechaLarga(turno.fecha), hora, detalle(turno), link];
      break;
    case 'recordatorio24':
      cuerpo = `Hola ${nombre}, te esperamos mañana en *${negocio.nombre}*.\n\n🗓️ ${fechaLarga(turno.fecha)} a las ${hora}\n${detalle(turno)}${lugar}`;
      invitacion = 'Si no podés venir, cambialo o cancelalo acá:';
      porChat = 'Si no podés venir, escribí *cancelar*.';
      parametros = [nombre, negocio.nombre, fechaLarga(turno.fecha), hora, detalle(turno), link];
      break;
    case 'recordatorio2':
      cuerpo = `${nombre}, en un rato te esperamos en *${negocio.nombre}*: hoy a las ${hora}.\n${detalle(turno)}${lugar}`;
      invitacion = '¿Cambio de planes?';
      junto = true;
      porChat = '¿Cambio de planes? Escribí *cancelar*.';
      parametros = [nombre, negocio.nombre, 'hoy', hora, detalle(turno), link];
      break;
    case 'cambio':
      cuerpo = `${nombre}, tu turno en *${negocio.nombre}* cambió.\n\n🗓️ ${cuandoRel} a las ${hora}\n${detalle(turno)}`;
      invitacion = 'Detalle:';
      junto = true;
      porChat = null;
      parametros = [nombre, negocio.nombre, fechaLarga(turno.fecha), hora, detalle(turno), link];
      break;
    case 'cancelacion':
      cuerpo = `${nombre}, cancelamos tu turno en *${negocio.nombre}* del ${fechaLarga(turno.fecha)} a las ${hora}.${
        turno.adelanto?.estado === 'devolviendo' ? `\n\nTe devolvemos ${turno.adelanto.tipo === 'total' ? 'lo que pagaste' : 'la seña'} (${precioTexto(turno.adelanto.monto)}) a tu cuenta de Mercado Pago.` : ''
      }`;
      invitacion = 'Cuando quieras sacar otro:';
      destino = linkReservas;
      junto = true;
      porChat = 'Cuando quieras sacar otro, escribí *turno*.';
      parametros = [nombre, negocio.nombre, fechaLarga(turno.fecha), hora, linkReservas];
      break;
    default:
      throw new Error(`Tipo de mensaje desconocido: ${tipo}`);
  }
  // Sin link, el cliente maneja el turno escribiendo en el chat.
  const conLink = Boolean(link && destino);
  let texto = conLink ? `${cuerpo}\n\n${invitacion}${junto ? ' ' : '\n'}${destino}` : [cuerpo, porChat].filter(Boolean).join('\n\n');
  let boton = conLink ? { cuerpo: `${cuerpo}\n\n${invitacion}`, texto: textoDeBoton(negocio.nombre), url: destino } : null;

  const propio = avisosDe(negocio).textos[tipo]?.trim();
  if (propio) {
    const fecha = tipo === 'recordatorio24' || tipo === 'cancelacion' ? fechaLarga(turno.fecha) : tipo === 'recordatorio2' ? 'hoy' : cuandoRel;
    const valores = { nombre, hora, cuando: fecha, negocio, turno, link: tipo === 'cancelacion' ? linkReservas : link };
    texto = conTextoPropio(propio, valores);
    // El botón reemplaza al link solo si el link va al final del texto propio.
    const sinLink = propio.replace(/\{link\}\s*$/, '');
    boton = conLink && sinLink !== propio && sinLink.trim() ? { ...boton, cuerpo: conTextoPropio(sinLink, valores) } : null;
  }
  return { texto, parametros, boton };
}

function bienvenida(negocio, nombre) {
  const propia = avisosDe(negocio).textos.respuesta?.trim();
  if (!propia) return `${nombre ? `Hola ${primerNombre(nombre)}` : 'Hola'}, gracias por escribir a *${negocio.nombre}*.`;
  const valores = { nombre: nombre ? primerNombre(nombre) : '', negocio: negocio.nombre, direccion: negocio.direccion ?? '' };
  return propia.replace(/ ?\{(\w+)\}/g, (todo, clave) => (clave in valores ? (valores[clave] ? todo.replace(/\{.*/, valores[clave]) : '') : todo)).trim();
}

export function respuestaAutomatica({ negocio, nombre, linkReservas, proximo }) {
  const saludo = nombre ? `Hola ${primerNombre(nombre)}` : 'Hola';
  if (proximo) {
    return `${saludo}, tu próximo turno en *${negocio.nombre}* es el ${fechaLarga(proximo.fecha)} a las ${aHora(proximo.hora)} (${proximo.servicioNombre}).\n\nPara cambiarlo o cancelarlo: ${proximo.link}\nPara sacar otro: ${linkReservas}`;
  }
  return `${bienvenida(negocio, nombre)}\n\nSacá tu turno en un minuto desde acá: ${linkReservas}`;
}

export function saludoChat({ negocio, nombre, proximo }) {
  const turno = proximo
    ? `Tu próximo turno es el ${fechaLarga(proximo.fecha)} a las ${aHora(proximo.hora)} (${proximo.servicioNombre}).\nSi no podés venir, escribí *cancelar*.`
    : null;
  return [bienvenida(negocio, nombre), turno, 'Para sacar un turno, escribí *turno*.'].filter(Boolean).join('\n\n');
}

// Un mensaje suelto para la cola, sin turno ni plantilla: solo sale como texto.
export function mensajeSuelto({ via, tipo, telefono, nombre = null, texto, Timestamp, FieldValue }) {
  const ahora = Timestamp.now();
  return {
    turnoId: null,
    tipo,
    via,
    telefono,
    nombre,
    texto,
    plantilla: null,
    estado: 'pendiente',
    intentos: 0,
    enviarEn: ahora,
    proximoIntento: ahora,
    vence: null,
    creado: FieldValue.serverTimestamp(),
    error: null,
    enviadoEn: null,
    idExterno: null
  };
}

export function proximaEspera(intentos) {
  return ESPERAS_MIN[Math.min(intentos - 1, ESPERAS_MIN.length - 1)];
}

export function recordatoriosPara(inicio, ahora = new Date()) {
  const lista = [];
  const r24 = new Date(inicio.getTime() - 24 * 3600000);
  const r2 = new Date(inicio.getTime() - 2 * 3600000);
  if (r24 > ahora) lista.push({ tipo: 'recordatorio24', enviarEn: r24 });
  if (r2 > ahora && inicio.getTime() - ahora.getTime() > 3 * 3600000) lista.push({ tipo: 'recordatorio2', enviarEn: r2 });
  return lista;
}

export function linkTurno(base, negocioId, turnoId, token) {
  return `${base.replace(/\/$/, '')}/${negocioId}/turno/${turnoId}?t=${token}`;
}

export function linkReservas(base, negocioId, telefono) {
  return `${base.replace(/\/$/, '')}/${negocioId}${telefono ? `?tel=${telefono}` : ''}`;
}

// Redirige a Google Maps con la dirección del negocio: más corto que el link de Maps y sigue andando si cambia la dirección.
export function linkMapa(base, negocioId) {
  return `${base.replace(/\/$/, '')}/${negocioId}/mapa`;
}

export function mapaDe(direccion) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccion)}`;
}

// En Android abre la app de Google Maps con la dirección ya buscada; sin la app, Chrome muestra la web.
export function mapaEnAndroid(direccion) {
  const web = mapaDe(direccion);
  return `intent://${web.replace(/^https:\/\//, '')}#Intent;scheme=https;package=com.google.android.apps.maps;S.browser_fallback_url=${encodeURIComponent(web)};end`;
}

// Chrome en Android, también como pestaña dentro de WhatsApp. En una WebView (; wv)) los links intent:// no abren nada.
export const abreAppDeMapas = (agente) => /Android/i.test(agente ?? '') && !/; wv\)/.test(agente ?? '');

export const mapaPara = (direccion, agente) => (abreAppDeMapas(agente) ? mapaEnAndroid(direccion) : mapaDe(direccion));
