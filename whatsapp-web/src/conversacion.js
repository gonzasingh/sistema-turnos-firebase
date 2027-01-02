import { franja, libresDelDia, personasPara, primerMinutoReservable } from '../../compartido/agenda.js';
import { aHora, ahoraEn, duracionTexto, fechaLarga, fechaRelativa, sumarDias } from '../../compartido/fechas.js';
import { conRecargo, textoDelPago } from '../../compartido/cobros.js';
import { enviaAviso, saludoChat } from '../../compartido/mensajes.js';
import { admiteVarias, conOpciones, nombreOpciones, opcionesDe } from '../../compartido/opciones.js';
import { precioTexto } from '../../compartido/planes.js';
import { vocabulario } from '../../compartido/vocabulario.js';

export const VENCE_MIN = 30;
const DIAS_POR_PAGINA = 7;

const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const esSi = (t) => /^(si|s|dale|ok|okay|confirmo|confirmar)\b/.test(t);
const esSalir = (t) => /^(salir|cancelar|basta)\b/.test(t);
const esVolver = (t) => t === '0' || /^(volver|atras)\b/.test(t);

export const pideTurno = (t) => /\b(turnos?|reservas?|reservar|reservo|cita|agendar)\b/.test(normalizar(t));
export const pideCancelar = (t) => /\b(cancel\w*|anular)\b/.test(normalizar(t));
export const pideCambio = (t) => /\b(cambi\w*|reprogram\w*)\b/.test(normalizar(t));

export function leerHora(texto) {
  const m = /^(?:a las )?(\d{1,2})(?:\s*[:.h]\s*(\d{2})|(\d{2}))?\s*(?:hs?\.?)?$/.exec(normalizar(texto));
  if (!m) return null;
  const horas = Number(m[1]);
  const minutos = Number(m[2] ?? m[3] ?? 0);
  return horas < 24 && minutos < 60 ? horas * 60 + minutos : null;
}

function elegida(t, opciones) {
  const m = /^(\d{1,2})[.)]?$/.exec(t);
  return m ? opciones[Number(m[1]) - 1] : undefined;
}

const numerar = (nombres) => nombres.map((n, i) => `*${i + 1}* ${n}`).join('\n');

const hoyDe = (ctx) => ahoraEn(ctx.negocio.zonaHoraria, ctx.ahora).fecha;

async function cargar(ctx) {
  if (!ctx.datos) {
    const hoy = hoyDe(ctx);
    const datos = await ctx.agenda(hoy, sumarDias(hoy, ctx.negocio.reservas?.diasVista ?? 30));
    ctx.datos = { ...datos, servicios: datos.servicios.map((s) => conRecargo(ctx.negocio, s)) };
  }
  return ctx.datos;
}

async function elegidoDe(ctx, flujo) {
  const { servicios } = await cargar(ctx);
  return servicios.find((s) => s.id === flujo.servicioId && s.activo !== false);
}

const servicioDe = async (ctx, flujo) => conOpciones(await elegidoDe(ctx, flujo), flujo.opcionIds);

async function libres(ctx, flujo, fecha) {
  const { equipo, bloqueos, ocupados } = await cargar(ctx);
  const servicio = await servicioDe(ctx, flujo);
  if (!servicio) return [];
  let personas = personasPara(servicio, equipo);
  if (flujo.personaId !== 'cualquiera') personas = personas.filter((p) => p.id === flujo.personaId);
  return libresDelDia({
    fecha,
    servicio,
    personas,
    bloqueos,
    ocupados,
    intervalo: ctx.negocio.reservas?.intervaloMin ?? 30,
    desdeMin: primerMinutoReservable(fecha, ctx.negocio, ctx.ahora)
  }).map((l) => l.min);
}

const ORDEN = ['servicio', 'opcion', 'persona', 'fecha', 'hora', 'nombre', 'extra', 'confirmar'];

const PASOS = {
  servicio: {
    async preguntar(ctx) {
      const { servicios } = await cargar(ctx);
      const activos = servicios.filter((s) => s.activo !== false).sort((a, b) => (a.orden ?? 99) - (b.orden ?? 99));
      if (!activos.length) return { fin: 'Por ahora no hay turnos para reservar por acá.' };
      if (activos.length === 1) return { saltear: { servicioId: activos[0].id } };
      return {
        texto: `¿Qué necesitás?\n\n${numerar(activos.map((s) => (s.mostrarDuracion === false || opcionesDe(s).length ? s.nombre : `${s.nombre} (${duracionTexto(s.duracion)})`)))}`,
        guardar: { opciones: activos.map((s) => s.id) }
      };
    },
    leer(ctx, flujo, t) {
      const servicioId = elegida(t, flujo.opciones);
      return servicioId ? { valor: { servicioId } } : { error: 'Respondé con el número de la opción.' };
    }
  },

  opcion: {
    async preguntar(ctx, flujo) {
      const servicio = await elegidoDe(ctx, flujo);
      const opciones = opcionesDe(servicio);
      if (!opciones.length) return { saltear: { opcionIds: null } };
      const lineas = opciones.map((o) =>
        [nombreOpciones([o]), servicio.mostrarDuracion !== false && duracionTexto(o.duracion), o.precio > 0 && precioTexto(o.precio)].filter(Boolean).join(' · ')
      );
      const varias = admiteVarias(servicio) && opciones.length > 1 ? '\n\nSi querés más de una, mandá los números separados por coma, por ejemplo *1, 2*.' : '';
      return { texto: `${servicio.nombre}: ¿cuál querés?\n\n${numerar(lineas)}${varias}`, guardar: { opciones: opciones.map((o) => o.id) } };
    },
    async leer(ctx, flujo, t) {
      const opcionIds = t.split(/[\s,;+y]+/).filter(Boolean).map((n) => elegida(n, flujo.opciones));
      if (!opcionIds.length || opcionIds.includes(undefined)) return { error: 'Respondé con el número de la opción.' };
      const servicio = await elegidoDe(ctx, flujo);
      if (conOpciones(servicio, opcionIds)) return { valor: { opcionIds } };
      return { error: admiteVarias(servicio) ? 'En un mismo turno no van opciones de mujeres y de hombres. Elegí de un solo grupo.' : 'Elegí una sola opción.' };
    }
  },

  persona: {
    async preguntar(ctx, flujo) {
      const { equipo } = await cargar(ctx);
      const servicio = await servicioDe(ctx, flujo);
      const personas = servicio ? personasPara(servicio, equipo).sort((a, b) => (a.orden ?? 99) - (b.orden ?? 99)) : [];
      if (!personas.length) return { fin: 'Por ahora no hay quién tome ese servicio. Escribí *turno* para elegir otro.' };
      if (personas.length === 1) return { saltear: { personaId: personas[0].id } };
      return {
        texto: `¿Con quién?\n\n${numerar([...personas.map((p) => p.nombre), 'Me da igual'])}`,
        guardar: { opciones: [...personas.map((p) => p.id), 'cualquiera'] }
      };
    },
    leer(ctx, flujo, t) {
      const personaId = elegida(t, flujo.opciones);
      return personaId ? { valor: { personaId } } : { error: 'Respondé con el número de la opción.' };
    }
  },

  fecha: {
    async preguntar(ctx, flujo) {
      const hoy = hoyDe(ctx);
      const dias = [];
      for (let i = 0; i <= (ctx.negocio.reservas?.diasVista ?? 30); i++) {
        const fecha = sumarDias(hoy, i);
        if ((await libres(ctx, flujo, fecha)).length) dias.push(fecha);
      }
      if (!dias.length) return { fin: 'No encontré lugar en los próximos días. Probá de nuevo más adelante.' };
      const pagina = (flujo.pagina ?? 0) * DIAS_POR_PAGINA < dias.length ? (flujo.pagina ?? 0) : 0;
      const visibles = dias.slice(pagina * DIAS_POR_PAGINA, (pagina + 1) * DIAS_POR_PAGINA);
      const nombres = visibles.map((f) => mayuscula(fechaRelativa(f, hoy)));
      const opciones = [...visibles];
      if (dias.length > DIAS_POR_PAGINA) {
        nombres.push('Ver otros días');
        opciones.push('mas');
      }
      return { texto: `¿Qué día?\n\n${numerar(nombres)}`, guardar: { opciones, pagina } };
    },
    leer(ctx, flujo, t) {
      const fecha = elegida(t, flujo.opciones);
      if (fecha === 'mas') return { repetir: { pagina: flujo.pagina + 1 } };
      return fecha ? { valor: { fecha } } : { error: 'Respondé con el número del día.' };
    }
  },

  hora: {
    async preguntar(ctx, flujo) {
      const horas = await libres(ctx, flujo, flujo.fecha);
      if (!horas.length) return { volverA: 'fecha', aviso: 'Ese día ya no tiene lugar.' };
      const franjas = new Map();
      horas.forEach((m) => franjas.set(franja(m), [...(franjas.get(franja(m)) ?? []), aHora(m)]));
      const lista = [...franjas].map(([nombre, hs]) => `*${nombre}:* ${hs.join(' · ')}`).join('\n');
      return { texto: `Horarios libres del ${fechaLarga(flujo.fecha)}:\n\n${lista}\n\nEscribí la hora que querés, por ejemplo *${aHora(horas[0])}*.` };
    },
    async leer(ctx, flujo, t) {
      const hora = leerHora(t);
      if (hora === null || !(await libres(ctx, flujo, flujo.fecha)).includes(hora)) {
        return { error: 'Ese horario no está en la lista. Escribí uno de los libres.' };
      }
      return { valor: { hora } };
    }
  },

  nombre: {
    async preguntar(ctx) {
      const perfil = ctx.nombrePerfil;
      return {
        texto: perfil
          ? `¿A nombre de quién? Respondé *sí* para usar *${perfil}* o escribí otro nombre.`
          : '¿A nombre de quién lo anoto?'
      };
    },
    leer(ctx, flujo, t, original) {
      if (esSi(t) && ctx.nombrePerfil) return { valor: { nombre: ctx.nombrePerfil.slice(0, 80) } };
      return t !== 'no' && original.length >= 2 && original.length <= 80 ? { valor: { nombre: original } } : { error: 'Escribime tu nombre.' };
    }
  },

  extra: {
    async preguntar(ctx) {
      const campo = ctx.negocio.campoExtra;
      if (!campo) return { saltear: { extra: null } };
      const ejemplo = campo.ejemplo ? ` (por ejemplo: ${campo.ejemplo})` : '';
      const saltear = campo.obligatorio ? '' : ' Escribí *no* para saltear.';
      return { texto: `${campo.etiqueta}${ejemplo}.${saltear}` };
    },
    leer(ctx, flujo, t, original) {
      if (!ctx.negocio.campoExtra.obligatorio && t === 'no') return { valor: { extra: null } };
      return original && original.length <= 120 ? { valor: { extra: original } } : { error: 'Escribilo en pocas palabras.' };
    }
  },

  confirmar: {
    async preguntar(ctx, flujo) {
      const { equipo } = await cargar(ctx);
      const servicio = await servicioDe(ctx, flujo);
      const persona = equipo.find((p) => p.id === flujo.personaId);
      const lineas = [
        `📌 ${servicio?.nombre ?? ''}`,
        `👤 ${persona?.nombre ?? vocabulario(ctx.negocio).cualquiera}`,
        `🗓️ ${fechaLarga(flujo.fecha)} a las ${aHora(flujo.hora)}`,
        `📝 ${[flujo.nombre, flujo.extra].filter(Boolean).join(' · ')}`
      ];
      if (ctx.negocio.direccion) lineas.push(`📍 ${ctx.negocio.direccion}`);
      return { texto: `Revisá tu turno en *${ctx.negocio.nombre}*:\n\n${lineas.join('\n')}\n\nRespondé *sí* para confirmar, *0* para volver o *salir*.` };
    },
    leer(ctx, flujo, t) {
      return esSi(t) ? { confirmar: true } : { error: 'Respondé *sí* para confirmar, *0* para volver o *salir*.' };
    }
  }
};

async function irA(ctx, flujo, paso, aviso) {
  const historial = flujo.historial ?? [];
  const i = historial.indexOf(paso);
  const base = { ...flujo, paso, historial: i >= 0 ? historial.slice(0, i) : historial };
  const r = await PASOS[paso].preguntar(ctx, base);
  if (r.fin) return { flujo: null, respuesta: r.fin };
  if (r.saltear) return irA(ctx, { ...base, ...r.saltear }, ORDEN[ORDEN.indexOf(paso) + 1], aviso);
  if (r.volverA) return irA(ctx, { ...base, pagina: 0 }, r.volverA, r.aviso);
  return { flujo: { ...base, ...r.guardar }, respuesta: [aviso, r.texto].filter(Boolean).join('\n\n') };
}

async function confirmar(ctx, flujo) {
  try {
    const r = await ctx.reservar({
      negocioId: ctx.negocio.id,
      servicioId: flujo.servicioId,
      ...(flujo.opcionIds ? { opcionIds: flujo.opcionIds } : {}),
      personaId: flujo.personaId,
      fecha: flujo.fecha,
      hora: flujo.hora,
      cliente: { nombre: flujo.nombre, telefono: ctx.telefono, extra: flujo.extra }
    });
    // Con seña el turno queda apartado hasta que paga: la confirmación sale cuando entra el pago o el negocio ve la transferencia.
    if (r?.pago) return { flujo: null, respuesta: textoDelPago(r.pago, { ...flujo, zona: ctx.negocio.zonaHoraria, ahora: ctx.ahora.getTime() }) };
    // La confirmación sale por la cola. Si ese aviso está apagado, se contesta acá para no dejar el chat colgado.
    if (enviaAviso(ctx.negocio, 'confirmacion')) return { flujo: null, respuesta: null };
    return {
      flujo: null,
      respuesta: `¡Listo! Tu turno quedó confirmado para el ${fechaLarga(flujo.fecha)} a las ${aHora(flujo.hora)}. Si no podés venir, escribí *cancelar*.`
    };
  } catch (e) {
    ctx.datos = null;
    // Sin poder cobrar la seña no sirve elegir otra hora.
    if (/seña|Mercado Pago/.test(e.message ?? '')) return { flujo: null, respuesta: e.message };
    if (e.codigo === 'ALREADY_EXISTS' || e.codigo === 'FAILED_PRECONDITION') return irA(ctx, flujo, 'hora', e.message);
    if (e.codigo === 'NOT_FOUND') return irA(ctx, flujo, 'servicio', e.message);
    if (e.codigo === 'RESOURCE_EXHAUSTED' || e.codigo === 'INVALID_ARGUMENT') return { flujo: null, respuesta: e.message };
    return { flujo, respuesta: 'No pude reservar. Respondé *sí* para probar de nuevo o *salir* para dejarlo.' };
  }
}

const resumen = (t) => `${fechaLarga(t.fecha)} a las ${aHora(t.hora)} (${t.servicioNombre})`;

function preguntarCancelacion(turno) {
  return {
    flujo: { paso: 'cancelar', elegido: turno.id },
    respuesta: `¿Cancelo tu turno del ${resumen(turno)}? Respondé *sí* o *no*.`
  };
}

function empezarCancelacion(ctx) {
  const { proximos } = ctx;
  if (!proximos.length) return { flujo: null, respuesta: 'No encontré turnos tuyos para cancelar. Para sacar uno, escribí *turno*.' };
  if (proximos.length === 1) return preguntarCancelacion(proximos[0]);
  return {
    flujo: { paso: 'cancelar', opciones: proximos.map((t) => t.id) },
    respuesta: `¿Cuál querés cancelar?\n\n${numerar(proximos.map(resumen))}\n\nRespondé con el número o *salir*.`
  };
}

async function seguirCancelacion(ctx, flujo, t) {
  const dejar = { flujo: null, respuesta: 'Listo, no cancelé nada.' };
  if (/^(no|salir)\b/.test(t)) return dejar;
  if (!flujo.elegido) {
    const turno = ctx.proximos.find((p) => p.id === elegida(t, flujo.opciones));
    return turno ? preguntarCancelacion(turno) : { flujo, respuesta: 'Respondé con el número del turno o *salir*.' };
  }
  const turno = ctx.proximos.find((p) => p.id === flujo.elegido);
  if (!turno) return dejar;
  if (!esSi(t)) return { flujo, respuesta: 'Respondé *sí* para cancelarlo o *no* para dejarlo.' };
  try {
    await ctx.cancelar(turno.id);
    return { flujo: null, respuesta: enviaAviso(ctx.negocio, 'cancelacion') ? null : 'Listo, cancelé tu turno. Para sacar otro, escribí *turno*.' };
  } catch (e) {
    const plazo = duracionTexto(ctx.negocio.reservas?.cambiosHastaMin ?? 120);
    return e.codigo === 'FAILED_PRECONDITION'
      ? { flujo: null, respuesta: `Ese turno ya no se puede cancelar por acá: se hace hasta ${plazo} antes. En un rato te responde alguien del negocio.` }
      : { flujo, respuesta: 'No pude cancelarlo. Respondé *sí* para probar de nuevo o *salir*.' };
  }
}

async function empezar(ctx, texto) {
  const { negocio, proximos, nombrePerfil } = ctx;
  if (pideCancelar(texto)) return empezarCancelacion(ctx);
  if (proximos.length && pideCambio(texto)) {
    return { flujo: null, respuesta: 'Para cambiarlo, primero escribí *cancelar* y después *turno* para elegir otro horario.' };
  }
  if (pideTurno(texto)) {
    const nombre = String(nombrePerfil ?? '').trim().split(/\s+/)[0];
    const intro = `¡Hola${nombre ? ` ${nombre}` : ''}! Te ayudo a sacar tu turno en *${negocio.nombre}*. Escribí *0* para volver o *salir* para dejarlo.`;
    return irA(ctx, {}, 'servicio', intro);
  }
  return { flujo: null, respuesta: saludoChat({ negocio, nombre: nombrePerfil, proximo: proximos[0] }), saludo: true };
}

async function seguir(ctx, flujo, texto) {
  const original = String(texto).trim();
  const t = normalizar(original);
  if (flujo.paso === 'cancelar') return seguirCancelacion(ctx, flujo, t);
  if (esSalir(t)) return { flujo: null, respuesta: 'Listo, no reservé nada. Cuando quieras, escribí *turno*.' };
  if (esVolver(t)) {
    const anterior = flujo.historial?.at(-1);
    return anterior
      ? irA(ctx, { ...flujo, pagina: 0 }, anterior)
      : { flujo: null, respuesta: 'Listo, lo dejamos acá. Cuando quieras, escribí *turno*.' };
  }

  const r = await PASOS[flujo.paso].leer(ctx, flujo, t, original);
  if (r.error) return { flujo, respuesta: r.error };
  if (r.repetir) return irA(ctx, { ...flujo, ...r.repetir }, flujo.paso);
  if (r.confirmar) return confirmar(ctx, flujo);
  const siguiente = ORDEN[ORDEN.indexOf(flujo.paso) + 1];
  return irA(ctx, { ...flujo, ...r.valor, historial: [...(flujo.historial ?? []), flujo.paso] }, siguiente);
}

export async function responder({ flujo, texto, ahora = new Date(), ...resto }) {
  const ctx = { ...resto, ahora, datos: null };
  const vigente = flujo?.paso && ahora.getTime() - flujo.actualizado < VENCE_MIN * 60000;
  const r = vigente ? await seguir(ctx, flujo, texto) : await empezar(ctx, texto);
  return { ...r, flujo: r.flujo ? { ...r.flujo, actualizado: ahora.getTime() } : null };
}
