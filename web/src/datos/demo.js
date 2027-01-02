import {
  atiendeEnHorario,
  bloques,
  claveOcupado,
  estaBloqueado,
  libresDelDia,
  personasPara,
  primerMinutoReservable
} from '../../../compartido/agenda.js';
import { cambiosAlCobrar, cambiosAlQuitar, cobrosEntre } from '../../../compartido/cobros.js';
import { aHora, ahoraEn, fechaRelativa, instante, sumarDias } from '../../../compartido/fechas.js';
import { normalizarTelefono, numeroDeContacto } from '../../../compartido/telefono.js';
import { armarMensaje, enviaAviso, linkMapa, linkReservas, linkTurno, plantillaDe, recordatoriosPara, viaDe } from '../../../compartido/mensajes.js';
import { ErrorDeDatos } from './errores.js';
import { COBRO_ONLINE, MODOS_COBRO, ajustesDeCobro, campoDelAdelanto, cobroDe, destinoDe, esTransferencia, leerAlias, serviciosALaVenta, textoDelPago } from '../../../compartido/cobros.js';
import { conOpciones, variantes } from '../../../compartido/opciones.js';
import { paraBorrar, seBorra } from '../../../compartido/limpieza.js';
import { permite, precioTexto, topeTurnosMes } from '../../../compartido/planes.js';
import { MODELO_BASE } from '../../../compartido/gemini.js';
import { correoDe, idDesde, nuevoNegocio, HORARIO_BASE } from '../../../compartido/negocio.js';
import { SUGERIDOS } from '../../../compartido/sugeridos.js';
import { ID_EJEMPLO, esEjemplo, rutaActual } from '../ejemplo.js';
import { ejemplo } from './ejemplo.js';

const iniciales = [ejemplo];
if (import.meta.env.VITE_DEMO || !import.meta.env.VITE_FIREBASE_API_KEY) iniciales.push(...(await import('./muestras.js')).muestras);
const negocios = Object.fromEntries(iniciales.map((n) => [n.id, n]));
// En la demo cada muestra tiene un plan distinto, para ver cómo queda cada uno.
Object.assign(negocios['consultorio-paz'] ?? {}, { plan: 'basico' });
Object.assign(negocios['taller-ruiz'] ?? {}, { plan: 'prueba', pruebaHasta: new Date(Date.now() + 12 * 86400000) });

const NOMBRES = [
  'Lucía Fernández', 'Martín Gómez', 'Sofía Díaz', 'Juan Pablo Romero', 'Valentina Sosa', 'Nicolás Herrera',
  'Camila Torres', 'Federico Ruiz', 'Agustina Medina', 'Lautaro Álvarez', 'Micaela Castro', 'Gonzalo Benítez',
  'Florencia Acosta', 'Matías Rojas', 'Paula Molina', 'Ezequiel Vera', 'Julieta Ortiz', 'Santiago Pereyra',
  'Rocío Navarro', 'Tomás Aguirre', 'Brenda Ríos', 'Ignacio Luna'
];
const MEDIOS = ['efectivo', 'efectivo', 'transferencia', 'mercadopago', 'mercadopago', 'tarjeta'];
const EXTRAS = {
  'Vehículo y patente': ['Gol Trend AB 123 CD', 'Corsa Classic KJH 442', 'Fiesta Kinetic AC 874 PL', 'Hilux AE 215 TR', 'Cronos AF 330 MN', '208 Feline AD 912 QS', 'Etios AB 774 JK'],
  'Obra social': ['OSDE 210', 'Swiss Medical', 'Particular', 'Galeno', 'Medifé', 'Particular', 'Sancor Salud']
};

const BASE_URL = import.meta.env.VITE_DEMO ? `${location.origin}${location.pathname}#` : location.origin;
const tiendas = {};
const oyentes = new Set();
// En el ejemplo no hace falta entrar: se ve el panel como lo ve el dueño.
let usuario = esEjemplo() ? { uid: 'ejemplo', usuario: 'ejemplo', nombre: 'Vera', negocioId: ID_EJEMPLO, rol: 'dueño' } : null;
const esStaff = () => Boolean(usuario) && /^\/[^/]+\/panel(\/|$)/.test(rutaActual());
const oyentesSesion = new Set();
const accesos = [];
const pedidos = [{ id: 'pedido-1', nombre: 'Romina Paz', negocio: 'Uñas Romi', rubro: 'unias', telefono: '5491155550188', mensaje: 'Somos dos, atendemos de martes a sábado.', creado: new Date(Date.now() - 5400000) }];
const emitirNegocios = (nid) => {
  emitir('*');
  emitir(nid);
};

function azar(semilla) {
  let s = semilla;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function hash(texto) {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const copia = (x) => structuredClone(x);
const nuevoId = () => Math.random().toString(36).slice(2, 12);

function tienda(nid) {
  if (tiendas[nid]) return tiendas[nid];
  const n = negocios[nid];
  if (!n) throw new ErrorDeDatos('No encontramos ese negocio', 'functions/not-found');
  const t = {
    negocio: n,
    servicios: n.inicial.servicios.map((s, i) => ({ precio: null, activo: true, orden: i, ...s })),
    equipo: n.inicial.equipo.map((p, i) => ({ activo: true, orden: i, horario: copia(n.inicial.horario), ...p })),
    bloqueos: [],
    turnos: [],
    clientes: {},
    mensajes: [],
    caja: [],
    comisiones: { ...n.comisiones },
    ocupados: new Map(),
    apartados: {},
    conversaciones: {},
    charlas: {},
    agente: n.id === ID_EJEMPLO
      ? {
          activo: true,
          claveCargada: true,
          terminaEn: 'k3Q9',
          nombre: 'Cami',
          tono: 'cercano',
          instrucciones: 'Si preguntan por estacionamiento, hay uno a media cuadra. Los sábados conviene reservar con anticipación.',
          preguntas: '¿Aceptan tarjeta? Sí, débito, crédito y Mercado Pago.\n¿Hacen alisado? No por ahora.',
          modelo: MODELO_BASE,
          avisarA: '5491155550000'
        }
      : { activo: false, claveCargada: false, nombre: '', tono: 'cercano', instrucciones: '', preguntas: '', modelo: MODELO_BASE, avisarA: '' },
    ignorados: n.id === ID_EJEMPLO ? { 5491155553344: 'Mamá' } : {},
    whatsapp: n.whatsapp?.via === 'web' ? (n.id === ID_EJEMPLO ? { estado: 'conectado', qr: null, numero: n.whatsapp.numero, latido: new Date(), conectadoEn: new Date(Date.now() - 9 * 86400000) } : { estado: 'sin_vincular', qr: null }) : null,
    simulado: false,
    cobros: n.cobros?.conectado ? { cuenta: 'ESTUDIOCOMETA', modo: 'cuenta', conectadoEn: new Date(Date.now() - 20 * 86400000) } : {}
  };
  tiendas[nid] = t;
  sembrar(t);
  sembrarCharlas(t);
  return t;
}

function sembrar(t) {
  const n = t.negocio;
  const r = azar(hash(n.id));
  const hoy = ahoraEn(n.zonaHoraria);
  const intervalo = n.reservas?.intervaloMin ?? 30;
  const extras = n.campoExtra ? EXTRAS[n.campoExtra.etiqueta] ?? ['Sin dato'] : null;
  const telefonos = NOMBRES.map((_, i) => `54911${String(30000000 + Math.floor(r() * 60000000) + i)}`);

  t.bloqueos.push({
    id: nuevoId(),
    desde: sumarDias(hoy.fecha, 9),
    hasta: sumarDias(hoy.fecha, 9),
    personaId: null,
    motivo: 'Inventario',
    creado: new Date()
  });
  if (t.equipo[1]) {
    t.bloqueos.push({
      id: nuevoId(),
      desde: sumarDias(hoy.fecha, 4),
      hasta: sumarDias(hoy.fecha, 6),
      personaId: t.equipo[1].id,
      motivo: 'Vacaciones',
      creado: new Date()
    });
  }

  for (let d = -(n.historial ?? 10); d <= 6; d++) {
    const fecha = sumarDias(hoy.fecha, d);
    for (const p of t.equipo) {
      const ocupacion = d < 0 ? 0.6 : d === 0 ? 0.55 : Math.max(0.15, 0.5 - d * 0.06);
      for (const rango of p.horario?.[['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'][new Date(fecha + 'T12:00:00Z').getUTCDay()]] ?? []) {
        const [hd, md] = rango.desde.split(':').map(Number);
        const [hh, mh] = rango.hasta.split(':').map(Number);
        let min = hd * 60 + md;
        const fin = hh * 60 + mh;
        while (min < fin) {
          const opciones = t.servicios.filter((s) => !p.servicios?.length || p.servicios.includes(s.id));
          const servicio = opciones[Math.floor(r() * opciones.length)];
          if (!servicio || min + servicio.duracion > fin) break;
          if (r() < ocupacion && !estaBloqueado(t.bloqueos, p.id, fecha, min, min + servicio.duracion)) {
            const k = Math.floor(r() * NOMBRES.length);
            const pasado = d < 0 || (d === 0 && min + servicio.duracion < hoy.min);
            const estado = pasado ? (r() < 0.08 ? 'ausente' : r() < 0.06 ? 'cancelado' : 'completado') : r() < 0.05 ? 'cancelado' : 'confirmado';
            crearTurno(t, {
              servicio,
              persona: p,
              fecha,
              hora: min,
              cliente: { nombre: NOMBRES[k], telefono: telefonos[k], extra: extras ? extras[k % extras.length] : null },
              estado,
              origen: r() < 0.8 ? 'web' : 'panel',
              visto: true,
              creado: new Date(Math.min(Date.now() - 3600000, instante(fecha, min, n.zonaHoraria).getTime() - (0.3 + r() * 5) * 86400000)),
              sembrado: true,
              pago: estado === 'completado' && servicio.precio && r() < 0.9 ? { medio: MEDIOS[Math.floor(r() * MEDIOS.length)], monto: servicio.precio, cuando: instante(fecha, min + servicio.duracion, n.zonaHoraria) } : null
            });
            min += servicio.duracion;
            min = Math.ceil(min / intervalo) * intervalo;
          } else {
            min += intervalo;
          }
        }
      }
    }
  }
  if (n.historial) {
    [
      [-2, 'Insumos de color', 46000, 'transferencia'],
      [-5, 'Toallas', 18500, 'efectivo'],
      [-12, 'Servicio de limpieza', 30000, 'efectivo'],
      [-20, 'Insumos', 52000, 'mercadopago']
    ].forEach(([d, detalle, monto, medio]) =>
      t.caja.push({ id: nuevoId(), tipo: 'gasto', fecha: sumarDias(hoy.fecha, d), detalle, monto, medio, creado: new Date() })
    );
  }
  // Los que reservaron desde la web pagaron la seña por Mercado Pago.
  for (const x of t.turnos.filter((x) => x.origen === 'web' && x.fecha >= sumarDias(hoy.fecha, -14)).filter((_, i) => i % 3 === 0)) {
    const cobro = cobroDe(n, x);
    if (!cobro) continue;
    x.adelanto = { tipo: cobro.tipo, monto: cobro.monto, estado: x.estado === 'cancelado' ? 'devuelto' : 'pagado', medio: 'mercadopago', idPago: nuevoId() };
    if (x.estado === 'cancelado') continue;
    if (cobro.tipo === 'sena' && x.pago) x.pago = { ...x.pago, monto: Math.max(0, x.pago.monto - cobro.monto) };
    x[campoDelAdelanto(cobro)] = { medio: 'mercadopago', monto: cobro.monto, neto: netoDeEjemplo(cobro.monto), cuando: x.creado ?? new Date(), online: true };
  }
  const proximos = t.turnos.filter((x) => x.estado === 'confirmado').slice(0, 2);
  proximos.forEach((x) => (x.visto = false));
  const conPrecio = t.turnos.filter((x) => x.estado === 'confirmado' && x.precio && x.fecha > hoy.fecha && !x.adelanto);
  if (conPrecio[2]) conPrecio[2].pago = { medio: 'transferencia', monto: conPrecio[2].precio, cuando: new Date() };
  if (conPrecio[5]) conPrecio[5].sena = { medio: 'mercadopago', monto: Math.round(conPrecio[5].precio / 2000) * 1000, cuando: new Date() };
  const conError = t.mensajes.find((m) => m.estado === 'enviado' && m.tipo === 'confirmacion' && m.creado > new Date(Date.now() - 3 * 86400000));
  if (conError) {
    conError.estado = 'fallido';
    conError.intentos = 6;
    conError.enviadoEn = null;
    conError.error = t.negocio.whatsapp?.via === 'web' ? 'Ese número no tiene WhatsApp' : '131026: Message undeliverable';
  }
}

function crearTurno(t, { servicio, persona, fecha, hora, cliente, estado = 'confirmado', origen = 'web', visto = false, creado = new Date(), sembrado = false, eligioCualquiera = false, pago = null, id = nuevoId(), token = nuevoId() + nuevoId(), cobrado = {} }) {
  const turno = {
    id,
    servicioId: servicio.id,
    servicioNombre: servicio.nombre,
    ...(servicio.elegidas ? { opciones: servicio.elegidas } : {}),
    duracion: servicio.duracion,
    mostrarDuracion: servicio.mostrarDuracion !== false,
    precio: servicio.precio ?? null,
    personaId: persona.id,
    personaNombre: persona.nombre,
    eligioCualquiera,
    fecha,
    hora,
    inicio: instante(fecha, hora, t.negocio.zonaHoraria),
    clienteId: cliente.telefono,
    cliente: { ...cliente },
    estado,
    origen,
    visto,
    token,
    pago,
    creado,
    historial: [],
    ...cobrado
  };
  t.turnos.push(turno);
  if (estado !== 'cancelado') bloques(hora, servicio.duracion).forEach((m) => t.ocupados.set(claveOcupado(persona.id, fecha, m), id));
  const c = t.clientes[cliente.telefono] ?? { id: cliente.telefono, telefono: cliente.telefono, turnos: 0, cancelados: 0, notas: '' };
  c.nombre = cliente.nombre;
  c.extra = cliente.extra ?? c.extra ?? null;
  c.turnos += 1;
  if (estado === 'cancelado') c.cancelados += 1;
  if (!c.ultimoTurno || fecha > c.ultimoTurno) c.ultimoTurno = fecha;
  t.clientes[cliente.telefono] = c;
  if (sembrado && turno.inicio < Date.now() - 4 * 86400000) return turno;
  encolar(t, turno, 'confirmacion', creado, sembrado);
  if (estado === 'cancelado') encolar(t, turno, 'cancelacion', creado, sembrado);
  return turno;
}

function encolar(t, turno, tipo, cuando = new Date(), sembrado = false) {
  const via = viaDe(t.negocio);
  if (!via) return;
  const ahora = new Date();
  const lista = [{ tipo, enviarEn: cuando }];
  if (tipo !== 'cancelacion') lista.push(...recordatoriosPara(turno.inicio, sembrado ? new Date(cuando.getTime() - 1) : ahora));
  const hoy = ahoraEn(t.negocio.zonaHoraria).fecha;
  for (const item of lista) {
    if (!enviaAviso(t.negocio, item.tipo)) continue;
    const { texto, parametros, boton } = armarMensaje(item.tipo, {
      negocio: t.negocio,
      turno,
      link: linkTurno(BASE_URL, t.negocio.id, turno.id, turno.token),
      linkReservas: linkReservas(BASE_URL, t.negocio.id),
      linkMapa: linkMapa(BASE_URL, t.negocio.id),
      hoy
    });
    const vencido = item.enviarEn <= ahora;
    const msj = {
      id: nuevoId(),
      turnoId: turno.id,
      tipo: item.tipo,
      via,
      telefono: turno.clienteId,
      nombre: turno.cliente.nombre,
      texto,
      boton,
      plantilla: plantillaDe(item.tipo) ? { nombre: plantillaDe(item.tipo).nombre, parametros } : null,
      estado: sembrado && vencido ? 'enviado' : 'pendiente',
      modo: via === 'meta' ? (item.tipo === 'confirmacion' && Math.random() < 0.5 ? (boton ? 'boton' : 'texto') : 'plantilla') : 'texto',
      intentos: sembrado && vencido ? 1 : 0,
      enviarEn: item.enviarEn,
      proximoIntento: item.enviarEn,
      vence: turno.inicio,
      creado: sembrado ? item.enviarEn : ahora,
      enviadoEn: sembrado && vencido ? item.enviarEn : null,
      error: null
    };
    if (msj.estado === 'enviado' && turno.inicio < ahora && item.enviarEn > turno.inicio) continue;
    t.mensajes.push(msj);
    if (!sembrado && vencido) despachar(t, msj);
  }
}

function despachar(t, msj, demora = 1400) {
  setTimeout(() => {
    if (msj.estado !== 'pendiente') return;
    if (msj.via === 'web' && t.whatsapp?.estado !== 'conectado') return;
    if (!enviaAviso(t.negocio, msj.tipo)) {
      Object.assign(msj, { estado: 'cancelado', error: 'Aviso apagado' });
      return emitir(t.negocio.id);
    }
    msj.estado = 'enviado';
    msj.intentos += 1;
    msj.enviadoEn = new Date();
    emitir(t.negocio.id);
  }, demora);
}

function cancelarPendientes(t, turnoId) {
  t.mensajes.filter((m) => m.turnoId === turnoId && m.estado === 'pendiente').forEach((m) => (m.estado = 'cancelado'));
}

function emitir(nid) {
  oyentes.forEach((o) => o.nid === nid && o.fn());
}

function escuchar(nid, fn) {
  const o = { nid, fn };
  oyentes.add(o);
  fn();
  return () => oyentes.delete(o);
}

function controlarFecha(t, fecha, hora, staff) {
  if (staff) return;
  const n = t.negocio;
  const hoy = ahoraEn(n.zonaHoraria).fecha;
  if (fecha > sumarDias(hoy, n.reservas?.diasVista ?? 30)) throw new ErrorDeDatos('Todavía no se puede reservar para esa fecha');
  if (hora < primerMinutoReservable(fecha, n)) throw new ErrorDeDatos('Ese horario ya pasó o está demasiado cerca');
}

function controlarTope(t, fecha, staff) {
  const tope = topeTurnosMes(t.negocio);
  if (tope === null) return;
  const usados = t.turnos.filter((x) => x.fecha.slice(0, 7) === fecha.slice(0, 7) && x.estado !== 'cancelado').length;
  if (usados < tope) return;
  throw new ErrorDeDatos(
    staff ? `Ese mes ya tiene los ${tope} turnos del plan Básico. Con el Pro no hay tope.` : 'Ese mes ya no quedan turnos para reservar online. Escribile al negocio por WhatsApp.',
    'functions/resource-exhausted'
  );
}

function candidatos(t, servicio, personaId, fecha, hora, duracion, ignorarTurno) {
  const fin = hora + duracion;
  return personasPara(servicio, t.equipo)
    .filter((p) => !personaId || personaId === 'cualquiera' || p.id === personaId)
    .filter((p) => atiendeEnHorario(p, fecha, hora, fin) && !estaBloqueado(t.bloqueos, p.id, fecha, hora, fin))
    .filter((p) => bloques(hora, duracion).every((m) => {
      const ocupante = t.ocupados.get(claveOcupado(p.id, fecha, m));
      return !ocupante || ocupante === ignorarTurno;
    }));
}

function publico(t, x) {
  return {
    id: x.id,
    negocioId: t.negocio.id,
    estado: x.estado,
    servicioId: x.servicioId,
    servicioNombre: x.servicioNombre,
    personaId: x.personaId,
    personaNombre: x.personaNombre,
    fecha: x.fecha,
    hora: x.hora,
    duracion: x.duracion,
    mostrarDuracion: x.mostrarDuracion !== false,
    cliente: { nombre: x.cliente.nombre },
    extra: x.cliente.extra ?? null,
    adelanto: x.adelanto ? { tipo: x.adelanto.tipo, monto: x.adelanto.monto, estado: x.adelanto.estado } : null
  };
}

// Lo que llega de un pago online en el ejemplo, con un descuento parecido al de Mercado Pago.
function netoDeEjemplo(monto) {
  return Math.round(monto * 0.92);
}

// Un horario guardado hasta que el negocio vea la transferencia.
function buscarApartado(t, turnoId, token) {
  const ap = t.apartados[turnoId];
  if (ap && !esStaff() && ap.turno.token !== token) throw new ErrorDeDatos('El link no es válido', 'functions/permission-denied');
  return ap;
}

const publicoDelApartado = (t, { turno, cobro, estado, vence, avisado }) => ({
  ...publico(t, turno),
  estado,
  modificable: false,
  pago: { ...cobro, ...destinoDe(t.negocio), link: null, vence, avisado: Boolean(avisado) }
});

function soltarEnDemo(t, { turno }) {
  bloques(turno.hora, turno.duracion).forEach((m) => t.ocupados.delete(claveOcupado(turno.personaId, turno.fecha, m)));
}

function buscarTurno(t, turnoId, token) {
  const turno = t.turnos.find((x) => x.id === turnoId);
  if (!turno) throw new ErrorDeDatos('No encontramos ese turno', 'functions/not-found');
  if (!esStaff() && turno.token !== token) throw new ErrorDeDatos('El link no es válido', 'functions/permission-denied');
  return turno;
}

function simularReservaEntrante(t) {
  if (t.simulado) return;
  t.simulado = true;
  setTimeout(() => {
    const n = t.negocio;
    const hoy = ahoraEn(n.zonaHoraria);
    for (let d = 0; d < 4; d++) {
      const fecha = sumarDias(hoy.fecha, d);
      for (const servicio of t.servicios.flatMap(variantes)) {
        const libres = libresDelDia({
          fecha,
          servicio,
          personas: personasPara(servicio, t.equipo),
          bloqueos: t.bloqueos,
          ocupados: new Set(t.ocupados.keys()),
          intervalo: n.reservas?.intervaloMin ?? 30,
          desdeMin: primerMinutoReservable(fecha, n)
        });
        if (!libres.length) continue;
        const elegido = libres[Math.floor(libres.length / 2)];
        const persona = t.equipo.find((p) => p.id === elegido.personas[0]);
        crearTurno(t, {
          servicio,
          persona,
          fecha,
          hora: elegido.min,
          cliente: { nombre: 'Carolina Paredes', telefono: '5491155550123', extra: n.campoExtra ? EXTRAS[n.campoExtra.etiqueta]?.[2] ?? null : null },
          visto: false
        });
        emitir(n.id);
        return;
      }
    }
  }, 9000);
  setTimeout(() => simularCambio(t), 24000);
  setTimeout(() => simularCancelacion(t), 40000);
}

const pendientesDe = (t) => {
  const manana = sumarDias(ahoraEn(t.negocio.zonaHoraria).fecha, 1);
  return t.turnos.filter((x) => x.estado === 'confirmado' && x.visto && x.fecha >= manana).sort((a, b) => a.inicio - b.inicio);
};

function simularCambio(t) {
  for (const turno of pendientesDe(t)) {
    const servicio = { ...t.servicios.find((s) => s.id === turno.servicioId), duracion: turno.duracion };
    const [libre] = libresDelDia({
      fecha: turno.fecha,
      servicio,
      personas: t.equipo.filter((p) => p.id === turno.personaId),
      bloqueos: t.bloqueos,
      ocupados: new Set(t.ocupados.keys()),
      intervalo: t.negocio.reservas?.intervaloMin ?? 30
    });
    if (!libre) continue;
    bloques(turno.hora, turno.duracion).forEach((m) => t.ocupados.delete(claveOcupado(turno.personaId, turno.fecha, m)));
    turno.historial.push({ fecha: turno.fecha, hora: turno.hora, personaId: turno.personaId, cambiadoEn: new Date() });
    Object.assign(turno, { hora: libre.min, inicio: instante(turno.fecha, libre.min, t.negocio.zonaHoraria), modificadoPor: 'cliente', modificado: new Date(), visto: false });
    bloques(turno.hora, turno.duracion).forEach((m) => t.ocupados.set(claveOcupado(turno.personaId, turno.fecha, m), turno.id));
    return emitir(t.negocio.id);
  }
}

function simularCancelacion(t) {
  const turno = pendientesDe(t).at(1);
  if (!turno) return;
  bloques(turno.hora, turno.duracion).forEach((m) => t.ocupados.delete(claveOcupado(turno.personaId, turno.fecha, m)));
  Object.assign(turno, { estado: 'cancelado', canceladoPor: 'cliente', motivo: 'Me surgió un viaje', canceladoEn: new Date(), visto: false });
  t.clientes[turno.clienteId].cancelados += 1;
  cancelarPendientes(t, turno.id);
  emitir(t.negocio.id);
}

// Charlas de ejemplo: una reserva que hizo el asistente, una confirmación y una consulta que pasó a una persona.
function sembrarCharlas(t) {
  const n = t.negocio;
  if (!permite(n, 'agente') || !n.whatsapp?.via) return;
  const hoy = ahoraEn(n.zonaHoraria).fecha;
  const ahora = Date.now();
  const hace = (min) => new Date(ahora - min * 60000);
  const futuros = t.turnos.filter((x) => x.estado === 'confirmado' && x.inicio > new Date(ahora + 3 * 3600000)).sort((a, b) => a.inicio - b.inicio);
  const charla = (telefono, nombre, ficha, mensajes) => {
    t.charlas[telefono] = mensajes.map(([de, texto, min]) => ({ id: nuevoId(), de, texto, creado: hace(min) }));
    const ultimo = t.charlas[telefono].at(-1);
    const entrante = t.charlas[telefono].filter((m) => m.de === 'cliente').at(-1);
    t.conversaciones[telefono] = {
      id: telefono,
      telefono,
      nombre,
      atiende: 'agente',
      motivo: '',
      resumen: '',
      sinLeer: 0,
      ...ficha,
      ultimoTexto: ultimo.texto,
      ultimoDe: ultimo.de,
      ultimoEntrante: entrante?.creado ?? null,
      actualizado: ultimo.creado,
      creado: t.charlas[telefono][0].creado
    };
  };
  const nombreDe = (x) => x.cliente.nombre.split(' ')[0];
  const reservado = futuros.at(-1);
  if (reservado) {
    reservado.origen = 'whatsapp';
    reservado.creado = hace(130);
    const cuando = fechaRelativa(reservado.fecha, hoy);
    charla(reservado.clienteId, reservado.cliente.nombre, { resumen: `Reservó ${reservado.servicioNombre.toLowerCase()} para ${cuando} a las ${aHora(reservado.hora)}.` }, [
      ['cliente', `Hola! Tenés lugar para ${reservado.servicioNombre.toLowerCase()} ${cuando}?`, 134],
      ['agente', `¡Hola, ${nombreDe(reservado)}! ${cuando[0].toUpperCase()}${cuando.slice(1)} tengo a las ${aHora(reservado.hora)} con ${reservado.personaNombre}. ¿Te lo reservo?`, 133],
      ['cliente', 'Dale, perfecto', 131],
      ['agente', `¡Listo! Te quedó *${reservado.servicioNombre}* ${cuando} a las *${aHora(reservado.hora)}* con ${reservado.personaNombre}. Ahora te llega la confirmación con el link por si necesitás cambiarlo.`, 130]
    ]);
  }
  const confirmado = futuros[0] !== reservado ? futuros[0] : null;
  if (confirmado) {
    confirmado.asistencia = 'confirmada';
    confirmado.asistenciaEn = hace(48);
    charla(confirmado.clienteId, confirmado.cliente.nombre, { resumen: 'Confirmó que viene al turno.' }, [
      ['automatico', `Hola ${nombreDe(confirmado)}, te recordamos tu turno de ${confirmado.servicioNombre} ${fechaRelativa(confirmado.fecha, hoy)} a las ${aHora(confirmado.hora)}.`, 52],
      ['cliente', 'Sí, voy! Gracias', 49],
      ['agente', `¡Genial, ${nombreDe(confirmado)}! Te esperamos a las ${aHora(confirmado.hora)}. Cualquier cosa escribime por acá.`, 48]
    ]);
  }
  charla('5491155550162', 'Diego Sanz', { atiende: 'persona', personaDesde: hace(22), motivo: 'Pregunta por un servicio que no está en la lista', sinLeer: 1 }, [
    ['cliente', 'Buenas, ¿hacen trabajos para eventos? Somos 4 personas un sábado temprano.', 24],
    ['agente', 'Eso lo tiene que ver alguien del equipo. Ya les pasé tu consulta y te escriben por acá en un rato.', 22]
  ]);
}

const sinTildes = (texto) => String(texto).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// En la demo no hay Gemini: estas respuestas muestran cómo charla el asistente, sin guardar turnos.
function respuestaDePrueba(t, ficha, texto) {
  const n = t.negocio;
  const voz = t.agente.nombre ? `Soy ${t.agente.nombre}, ` : 'Soy ';
  const dicho = sinTildes(texto);
  const servicios = serviciosALaVenta(n, t.servicios).flatMap(variantes);
  const servicio = servicios.find((s) => dicho.includes(sinTildes(s.nombre))) ?? ficha.servicio ?? servicios[0];
  const hora = /\b(\d{1,2})(?:[:.](\d{2}))?\b/.exec(dicho);
  const orden = /\bprimer/.test(dicho) ? 0 : /\bsegund/.test(dicho) ? 1 : /\b(ultim|tercer)/.test(dicho) ? -1 : null;
  const elegida = ficha.ofrecidos && (hora ? ficha.ofrecidos.find((o) => o.min === Number(hora[1]) * 60 + Number(hora[2] ?? 0)) : orden !== null ? ficha.ofrecidos.at(orden) : null);
  if (elegida) {
    const persona = t.equipo.find((p) => p.id === elegida.personas[0]);
    ficha.ofrecidos = null;
    const cobro = cobroDe(n, servicio);
    if (esTransferencia(cobro)) {
      const pago = { ...cobro, ...destinoDe(n), vence: Date.now() + ajustesDeCobro(n).espera * 60000 };
      return `${textoDelPago(pago, { fecha: elegida.fecha, hora: elegida.min, zona: n.zonaHoraria })}\n\n(Es una prueba: no se guardó ningún horario).`;
    }
    ficha.resumen = `Reservaría ${servicio.nombre.toLowerCase()} para el ${elegida.fecha} a las ${aHora(elegida.min)}.`;
    return `¡Listo! Te quedó *${servicio.nombre}* ${fechaRelativa(elegida.fecha, ahoraEn(n.zonaHoraria).fecha)} a las *${aHora(elegida.min)}*${persona ? ` con ${persona.nombre}` : ''}. Te llega la confirmación por acá.\n\n(Es una prueba: no se guardó ningún turno).`;
  }
  if (/precio|cuanto|sale|cuesta|valor/.test(dicho)) {
    const lista = servicios.filter((s) => s.precio).slice(0, 4).map((s) => `• ${s.nombre}: ${precioTexto(s.precio)}`);
    return lista.length ? `Te paso los precios:\n${lista.join('\n')}\n\n¿Querés que te busque un turno?` : 'Los precios te los confirma el equipo cuando vengas. ¿Querés que te busque un turno?';
  }
  if (/cancel|cambi|reprogram/.test(dicho)) return 'Decime qué turno querés cambiar o cancelar y lo hago al toque. En esta prueba no tenés turnos sacados, así que probá primero con "quiero un turno".';
  if (/turno|reserv|lugar|disponib|hora|manana|hoy|lunes|martes|miercoles|jueves|viernes|sabado/.test(dicho) || ficha.servicio) {
    const hoy = ahoraEn(n.zonaHoraria);
    for (let d = /manana/.test(dicho) ? 1 : 0; d < 8; d++) {
      const fecha = sumarDias(hoy.fecha, d);
      const libres = libresDelDia({
        fecha,
        servicio,
        personas: personasPara(servicio, t.equipo),
        bloqueos: t.bloqueos,
        ocupados: new Set(t.ocupados.keys()),
        intervalo: n.reservas?.intervaloMin ?? 30,
        desdeMin: primerMinutoReservable(fecha, n)
      });
      if (libres.length < 2) continue;
      const opciones = [libres[0], libres[Math.floor(libres.length / 2)], libres.at(-1)].filter((o, i, a) => a.findIndex((x) => x.min === o.min) === i);
      ficha.ofrecidos = opciones.map((o) => ({ ...o, fecha }));
      ficha.servicio = servicio;
      const horas = opciones.map((o) => aHora(o.min));
      return `Para *${servicio.nombre}* ${fechaRelativa(fecha, hoy.fecha)} tengo ${horas.slice(0, -1).join(', ')} o ${horas.at(-1)}. ¿Cuál te queda mejor?`;
    }
    return 'Esta semana no me quedan horarios libres para eso. ¿Te busco para la semana que viene?';
  }
  return `¡Hola! ${voz}el asistente de ${n.nombre}. Te puedo dar un turno, pasarte precios o cambiar uno que ya tengas. ¿En qué te ayudo?`;
}

function conectarEnDemo(negocioId, cuenta) {
  negocios[negocioId].cobros = { ...ajustesDeCobro(negocios[negocioId]), conectado: true };
  tienda(negocioId).cobros = { cuenta, modo: 'cuenta', conectadoEn: new Date() };
  emitirNegocios(negocioId);
  return { cuenta };
}

function pasarAMeta(negocioId, cambios) {
  const avisosA = `${location.origin}/api/whatsapp`;
  negocios[negocioId].whatsapp = { ...negocios[negocioId].whatsapp, ...cambios, via: 'meta', avisosA, conectado: true, tokenVence: null, falla: null };
  tienda(negocioId).mensajes.filter((m) => m.estado === 'pendiente').forEach((m) => (m.via = 'meta'));
  emitirNegocios(negocioId);
}

export const datos = {
  modo: 'demo',

  escucharNegocio(nid, cb) {
    return escuchar(nid, () => cb(negocios[nid] ? { ...negocios[nid] } : null));
  },
  escucharNegocios(cb) {
    return escuchar('*', () => cb(Object.values(negocios).map((n) => ({ ...n })).sort((a, b) => a.nombre.localeCompare(b.nombre))));
  },
  escucharAccesos(cb) {
    return escuchar('*', () => cb([...accesos]));
  },
  async guardarNegocio(nid, cambios) {
    await esperar(350);
    for (const [clave, valor] of Object.entries(cambios)) {
      const partes = clave.split('.');
      let destino = negocios[nid];
      for (const parte of partes.slice(0, -1)) destino = destino[parte] = { ...destino[parte] };
      destino[partes.at(-1)] = valor;
    }
    emitirNegocios(nid);
  },
  async pausarNegocio(nid, activo) {
    await esperar(300);
    negocios[nid].activo = activo;
    emitirNegocios(nid);
  },
  async cambiarPlan(nid, plan) {
    await esperar(300);
    negocios[nid].plan = plan;
    emitirNegocios(nid);
  },
  async crearNegocio({ negocioId, nombre, rubro, plan, usuario: quien }) {
    await esperar(600);
    if (negocios[negocioId]) throw new ErrorDeDatos('Ya hay un turnero con ese link', 'functions/already-exists');
    const base = nuevoNegocio({ id: negocioId, nombre, rubro, plan });
    negocios[negocioId] = { ...base, inicial: { servicios: SUGERIDOS[rubro].map((s) => ({ ...s, id: idDesde(s.nombre) })), equipo: [], horario: HORARIO_BASE } };
    accesos.push({ id: nuevoId(), negocioId, usuario: quien, email: correoDe(quien), rol: 'dueño' });
    emitirNegocios(negocioId);
    return { negocioId, usuario: quien };
  },
  async definirAcceso({ negocioId, usuario: quien }) {
    await esperar(400);
    const i = accesos.findIndex((a) => a.negocioId === negocioId);
    if (i >= 0) accesos.splice(i, 1);
    accesos.push({ id: nuevoId(), negocioId, usuario: quien, email: correoDe(quien), rol: 'dueño' });
    emitirNegocios(negocioId);
    return { usuario: quien };
  },
  async eliminarNegocio({ negocioId }) {
    await esperar(500);
    delete negocios[negocioId];
    delete tiendas[negocioId];
    emitirNegocios(negocioId);
    return { ok: true };
  },

  async pedirTurnero(d) {
    await esperar(700);
    pedidos.unshift({ id: nuevoId(), ...d, creado: new Date() });
    emitir('*');
    return { ok: true };
  },
  escucharPedidos(cb) {
    return escuchar('*', () => cb([...pedidos]));
  },
  async borrarPedido(id) {
    await esperar(200);
    pedidos.splice(pedidos.findIndex((p) => p.id === id), 1);
    emitir('*');
  },

  escucharCatalogo(nid, cb) {
    const t = tienda(nid);
    return escuchar(nid, () =>
      cb({
        servicios: copia(t.servicios).sort((a, b) => a.orden - b.orden),
        equipo: copia(t.equipo).sort((a, b) => a.orden - b.orden),
        bloqueos: copia(t.bloqueos)
      })
    );
  },

  escucharOcupados(nid, desde, hasta, cb) {
    const t = tienda(nid);
    return escuchar(nid, () => cb(new Set([...t.ocupados.keys()].filter((k) => {
      const f = k.split('_')[1];
      return f >= desde && f <= hasta;
    }))));
  },

  async reservar(d) {
    await esperar(700);
    const t = tienda(d.negocioId);
    const staff = esStaff();
    controlarFecha(t, d.fecha, d.hora, staff);
    const nombre = String(d.cliente?.nombre ?? '').trim();
    if (!nombre) throw new ErrorDeDatos('Falta tu nombre', 'functions/invalid-argument');
    const telefono = normalizarTelefono(d.cliente?.telefono);
    if (!telefono) throw new ErrorDeDatos('Revisá el número de WhatsApp', 'functions/invalid-argument');
    const campo = t.negocio.campoExtra;
    const extra = String(d.cliente?.extra ?? '').trim() || null;
    if (campo?.obligatorio && !extra) throw new ErrorDeDatos(`Falta ${campo.etiqueta.toLowerCase()}`, 'functions/invalid-argument');
    const elegido = serviciosALaVenta(t.negocio, t.servicios).find((s) => s.id === d.servicioId);
    if (!elegido) throw new ErrorDeDatos('Ese servicio ya no está disponible', 'functions/not-found');
    const servicio = conOpciones(elegido, d.opcionIds);
    if (!servicio) throw new ErrorDeDatos('Lo que elegiste ya no está disponible. Elegilo de nuevo.', 'functions/not-found');
    controlarTope(t, d.fecha, staff);
    if (!staff) {
      const max = t.negocio.reservas?.maxActivosPorCliente ?? 3;
      const hoy = ahoraEn(t.negocio.zonaHoraria).fecha;
      const activos = t.turnos.filter((x) => x.clienteId === telefono && x.estado === 'confirmado' && x.fecha >= hoy).length;
      if (activos >= max) throw new ErrorDeDatos(`Ya tenés ${max} turnos pendientes. Cancelá alguno para sacar otro.`, 'functions/resource-exhausted');
    }
    const posibles = candidatos(t, servicio, d.personaId, d.fecha, d.hora, servicio.duracion);
    if (!posibles.length) throw new ErrorDeDatos('Alguien reservó ese horario recién. Elegí otro.', 'functions/already-exists');
    const carga = {};
    t.turnos.filter((x) => x.fecha === d.fecha && x.estado === 'confirmado').forEach((x) => (carga[x.personaId] = (carga[x.personaId] ?? 0) + x.duracion));
    posibles.sort((a, b) => (carga[a.id] ?? 0) - (carga[b.id] ?? 0));
    const pedido = { servicio, persona: posibles[0], fecha: d.fecha, hora: d.hora, cliente: { nombre, telefono, extra }, origen: staff ? 'panel' : 'web', visto: staff, eligioCualquiera: d.personaId === 'cualquiera' };
    const adelanto = staff ? null : cobroDe(t.negocio, servicio);
    if (esTransferencia(adelanto)) {
      const id = nuevoId();
      const token = nuevoId() + nuevoId();
      const inicio = instante(d.fecha, d.hora, t.negocio.zonaHoraria);
      const ap = {
        pedido: { ...pedido, id, token },
        turno: { id, token, servicioId: servicio.id, servicioNombre: servicio.nombre, personaId: posibles[0].id, personaNombre: posibles[0].nombre, fecha: d.fecha, hora: d.hora, duracion: servicio.duracion, mostrarDuracion: servicio.mostrarDuracion, clienteId: telefono, cliente: { nombre, telefono, extra } },
        cobro: adelanto,
        estado: 'esperando_pago',
        inicio: inicio.getTime(),
        creado: Date.now(),
        vence: Math.min(Date.now() + ajustesDeCobro(t.negocio).espera * 60000, inicio.getTime()),
        avisado: null
      };
      t.apartados[id] = ap;
      bloques(d.hora, servicio.duracion).forEach((m) => t.ocupados.set(claveOcupado(posibles[0].id, d.fecha, m), id));
      emitir(t.negocio.id);
      return { ...publicoDelApartado(t, ap), token, link: linkTurno(BASE_URL, t.negocio.id, id, token) };
    }
    const turno = crearTurno(t, pedido);
    // En el ejemplo no se pasa por Mercado Pago: la seña queda pagada al toque.
    const cobro = adelanto;
    if (cobro) {
      turno.adelanto = { tipo: cobro.tipo, monto: cobro.monto, estado: 'pagado', medio: 'mercadopago', idPago: nuevoId() };
      turno[campoDelAdelanto(cobro)] = { medio: 'mercadopago', monto: cobro.monto, neto: netoDeEjemplo(cobro.monto), cuando: new Date(), online: true };
    }
    emitir(t.negocio.id);
    return { ...publico(t, turno), token: turno.token, link: linkTurno(BASE_URL, t.negocio.id, turno.id, turno.token) };
  },

  async verTurno({ negocioId, turnoId, token }) {
    await esperar(450);
    const t = tienda(negocioId);
    const ap = buscarApartado(t, turnoId, token);
    if (ap) return publicoDelApartado(t, ap);
    const turno = buscarTurno(t, turnoId, token);
    const margen = (t.negocio.reservas?.cambiosHastaMin ?? 120) * 60000;
    return { ...publico(t, turno), modificable: turno.estado === 'confirmado' && turno.inicio.getTime() - Date.now() >= margen };
  },

  async cambiarTurno({ negocioId, turnoId, token, fecha, hora, personaId }) {
    await esperar(650);
    const t = tienda(negocioId);
    const turno = buscarTurno(t, turnoId, token);
    if (turno.estado !== 'confirmado') throw new ErrorDeDatos('Este turno ya no se puede cambiar');
    controlarFecha(t, fecha, hora, esStaff());
    if (fecha.slice(0, 7) !== turno.fecha.slice(0, 7)) controlarTope(t, fecha, esStaff());
    const servicio = t.servicios.find((s) => s.id === turno.servicioId) ?? { id: turno.servicioId };
    const posibles = candidatos(t, servicio, personaId ?? turno.personaId, fecha, hora, turno.duracion, turno.id);
    if (!posibles.length) throw new ErrorDeDatos('Ese horario se acaba de ocupar. Elegí otro.', 'functions/already-exists');
    bloques(turno.hora, turno.duracion).forEach((m) => t.ocupados.delete(claveOcupado(turno.personaId, turno.fecha, m)));
    turno.historial.push({ fecha: turno.fecha, hora: turno.hora, personaId: turno.personaId, cambiadoEn: new Date() });
    Object.assign(turno, {
      personaId: posibles[0].id,
      personaNombre: posibles[0].nombre,
      fecha,
      hora,
      inicio: instante(fecha, hora, t.negocio.zonaHoraria),
      modificadoPor: esStaff() ? 'negocio' : 'cliente',
      modificado: new Date(),
      visto: esStaff(),
      recordado: false
    });
    bloques(hora, turno.duracion).forEach((m) => t.ocupados.set(claveOcupado(turno.personaId, fecha, m), turno.id));
    cancelarPendientes(t, turno.id);
    encolar(t, turno, 'cambio');
    emitir(t.negocio.id);
    return publico(t, turno);
  },

  async avisarTransferencia({ negocioId, turnoId, token }) {
    await esperar(500);
    const t = tienda(negocioId);
    const ap = buscarApartado(t, turnoId, token);
    Object.assign(ap, { avisado: ap.avisado ?? Date.now(), vence: ap.inicio });
    emitir(negocioId);
    return publicoDelApartado(t, ap);
  },
  async confirmarTransferencia({ negocioId, turnoId }) {
    await esperar(600);
    const t = tienda(negocioId);
    const { pedido, cobro } = t.apartados[turnoId];
    delete t.apartados[turnoId];
    const cobrado = {
      adelanto: { tipo: cobro.tipo, monto: cobro.monto, estado: 'pagado', medio: 'transferencia' },
      [campoDelAdelanto(cobro)]: { medio: 'transferencia', monto: cobro.monto, cuando: new Date() }
    };
    const turno = crearTurno(t, { ...pedido, visto: true, cobrado });
    emitir(negocioId);
    return publico(t, turno);
  },

  async cancelarTurno({ negocioId, turnoId, token, motivo, avisar = true, devolver }) {
    await esperar(600);
    const t = tienda(negocioId);
    const ap = buscarApartado(t, turnoId, token);
    if (ap) {
      ap.estado = 'cancelado';
      soltarEnDemo(t, ap);
      emitir(negocioId);
      return { ok: true };
    }
    const turno = buscarTurno(t, turnoId, token);
    if (turno.estado !== 'confirmado') throw new ErrorDeDatos('Este turno ya estaba cancelado');
    const devuelve = turno.adelanto?.estado === 'pagado' && turno.adelanto.medio !== 'transferencia' && (esStaff() ? devolver !== false : ajustesDeCobro(t.negocio).devolver !== false);
    if (devuelve) turno.adelanto = { ...turno.adelanto, estado: 'devolviendo' };
    bloques(turno.hora, turno.duracion).forEach((m) => t.ocupados.delete(claveOcupado(turno.personaId, turno.fecha, m)));
    Object.assign(turno, { estado: 'cancelado', canceladoPor: esStaff() ? 'negocio' : 'cliente', motivo: motivo || null, canceladoEn: new Date(), visto: esStaff() });
    t.clientes[turno.clienteId].cancelados += 1;
    cancelarPendientes(t, turno.id);
    if (avisar) encolar(t, turno, 'cancelacion');
    if (devuelve) Object.assign(turno, { adelanto: { ...turno.adelanto, estado: 'devuelto' }, [campoDelAdelanto(turno.adelanto)]: null });
    emitir(t.negocio.id);
    return { ok: true, devuelto: devuelve || null };
  },

  async calendarioDelNegocio({ negocioId, nuevo }) {
    await esperar(400);
    const t = tienda(negocioId);
    if (!t.calendario || nuevo) t.calendario = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[b % 64]).join('');
    return { url: `${location.origin}/api/calendario/${t.calendario}.ics` };
  },

  async reintentarMensaje({ negocioId, mensajeId }) {
    await esperar(400);
    const t = tienda(negocioId);
    const m = t.mensajes.find((x) => x.id === mensajeId);
    Object.assign(m, { estado: 'pendiente', intentos: 0, error: null, proximoIntento: new Date() });
    emitir(negocioId);
    despachar(t, m, 1200);
    return { estado: 'pendiente' };
  },

  async borrarRegistros({ negocioId, de, ids, cuales }) {
    await esperar(400);
    const t = tienda(negocioId);
    const todos = { mensajes: t.mensajes, chats: Object.entries(t.conversaciones).map(([id, c]) => ({ id, ...c })), cancelados: t.turnos }[de];
    const fuera = new Set((ids ? todos.filter((x) => ids.includes(x.id) && seBorra(de, x)) : paraBorrar(de, todos, cuales)).map((x) => x.id));
    if (de === 'mensajes') t.mensajes = t.mensajes.filter((m) => !fuera.has(m.id));
    else if (de === 'cancelados') t.turnos = t.turnos.filter((x) => !fuera.has(x.id));
    else
      fuera.forEach((id) => {
        delete t.conversaciones[id];
        delete t.charlas[id];
      });
    emitir(negocioId);
    return { borrados: fuera.size };
  },
  async turnosCancelados(nid) {
    await esperar(300);
    return copia(tienda(nid).turnos.filter((x) => x.estado === 'cancelado'));
  },

  sesion(cb) {
    oyentesSesion.add(cb);
    cb(usuario);
    return () => oyentesSesion.delete(cb);
  },
  async ingresar(email, clave) {
    await esperar(600);
    if (!email) throw new ErrorDeDatos('Escribí el usuario', 'auth/invalid-email');
    if (!clave) throw new ErrorDeDatos('Escribí la clave', 'auth/invalid-credential');
    const acceso = accesos.find((a) => a.usuario === email);
    usuario = acceso
      ? { uid: acceso.id, ...acceso }
      : { uid: 'demo', email: correoDe(email), usuario: email, nombre: email.split('@')[0], negocioId: '*', rol: 'admin' };
    oyentesSesion.forEach((cb) => cb(usuario));
  },
  async salir() {
    if (usuario?.uid === 'ejemplo') return;
    usuario = null;
    oyentesSesion.forEach((cb) => cb(null));
  },
  async recuperarClave() {
    await esperar(500);
  },

  escucharTurnos(nid, desde, hasta, cb) {
    const t = tienda(nid);
    if (esStaff()) simularReservaEntrante(t);
    return escuchar(nid, () =>
      cb(copia(t.turnos.filter((x) => x.fecha >= desde && x.fecha <= hasta)).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora - b.hora))
    );
  },
  async marcarVisto(nid, id) {
    const turno = tienda(nid).turnos.find((x) => x.id === id);
    if (turno && !turno.visto) {
      turno.visto = true;
      emitir(nid);
    }
  },
  async cambiarEstado(nid, id, estado) {
    await esperar(250);
    const turno = tienda(nid).turnos.find((x) => x.id === id);
    Object.assign(turno, { estado, visto: true });
    emitir(nid);
  },

  async marcarRecordado(nid, id) {
    tienda(nid).turnos.find((x) => x.id === id).recordado = true;
    emitir(nid);
  },
  async cobrarTurno({ negocioId, turnoId, tipo, medio, monto, cuando }) {
    await esperar(250);
    const t = tienda(negocioId);
    const turno = t.turnos.find((x) => x.id === turnoId);
    const fallar = (codigo, mensaje) => new ErrorDeDatos(mensaje, `functions/${codigo}`);
    Object.assign(turno, cambiosAlCobrar(turno, { tipo, medio, monto }, { ahora: ahoraEn(t.negocio.zonaHoraria), cuando: new Date(cuando ?? Date.now()), repone: cuando != null, fallar }));
    emitir(negocioId);
  },
  async corregirNeto({ negocioId, turnoId, tipo, neto }) {
    await esperar(250);
    tienda(negocioId).turnos.find((x) => x.id === turnoId)[tipo].neto = neto;
    emitir(negocioId);
  },
  async completarNetos() {
    return { completados: 0 };
  },
  async quitarCobro({ negocioId, turnoId, tipo }) {
    await esperar(250);
    const turno = tienda(negocioId).turnos.find((x) => x.id === turnoId);
    if ((tipo ? [tipo] : ['sena', 'pago']).some((campo) => turno[campo]?.online)) throw new ErrorDeDatos(COBRO_ONLINE, 'functions/failed-precondition');
    Object.assign(turno, cambiosAlQuitar(tipo));
    emitir(negocioId);
  },
  escucharAdelantados(nid, desde, hasta, zona, cb) {
    const t = tienda(nid);
    return escuchar(nid, () => cb(copia(t.turnos.filter((x) => x.fecha > hasta && cobrosEntre([x], desde, hasta, zona).length))));
  },
  escucharCaja(nid, desde, hasta, cb) {
    const t = tienda(nid);
    return escuchar(nid, () => cb(copia(t.caja.filter((m) => m.fecha >= desde && m.fecha <= hasta)).sort((a, b) => b.fecha.localeCompare(a.fecha))));
  },
  async guardarMovimiento(nid, m) {
    await esperar(250);
    tienda(nid).caja.push({ id: nuevoId(), ...m, creado: new Date() });
    emitir(nid);
  },
  async borrarMovimiento(nid, id) {
    const t = tienda(nid);
    t.caja = t.caja.filter((m) => m.id !== id);
    emitir(nid);
  },
  escucharComisiones(nid, cb) {
    const t = tienda(nid);
    return escuchar(nid, () => cb({ ...t.comisiones }));
  },
  async guardarComisiones(nid, comisiones) {
    await esperar(250);
    tienda(nid).comisiones = { ...comisiones };
    emitir(nid);
  },

  escucharClientes(nid, cb) {
    const t = tienda(nid);
    return escuchar(nid, () => cb(copia(Object.values(t.clientes)).sort((a, b) => b.ultimoTurno.localeCompare(a.ultimoTurno))));
  },
  async turnosDeCliente(nid, telefono) {
    await esperar(300);
    return copia(tienda(nid).turnos.filter((x) => x.clienteId === telefono)).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.hora - a.hora);
  },
  async guardarNotas(nid, telefono, notas) {
    await esperar(300);
    tienda(nid).clientes[telefono].notas = notas;
    emitir(nid);
  },

  async guardarServicio(nid, s) {
    await esperar(350);
    const t = tienda(nid);
    const existente = s.id && t.servicios.find((x) => x.id === s.id);
    if (existente) Object.assign(existente, s);
    else t.servicios.push({ activo: true, orden: t.servicios.length, ...s, id: nuevoId() });
    emitir(nid);
  },
  async borrarServicio(nid, id) {
    await esperar(300);
    const t = tienda(nid);
    t.servicios = t.servicios.filter((x) => x.id !== id);
    emitir(nid);
  },
  async guardarPersona(nid, p) {
    await esperar(350);
    const t = tienda(nid);
    const existente = p.id && t.equipo.find((x) => x.id === p.id);
    if (existente) Object.assign(existente, p);
    else t.equipo.push({ activo: true, orden: t.equipo.length, servicios: [], horario: copia(t.negocio.inicial.horario), ...p, id: nuevoId() });
    emitir(nid);
  },
  async borrarPersona(nid, id) {
    await esperar(300);
    const t = tienda(nid);
    t.equipo = t.equipo.filter((x) => x.id !== id);
    emitir(nid);
  },
  async guardarHorario(nid, personaId, horario) {
    await esperar(400);
    tienda(nid).equipo.find((x) => x.id === personaId).horario = copia(horario);
    emitir(nid);
  },
  async guardarBloqueo(nid, b) {
    await esperar(350);
    const t = tienda(nid);
    const existente = b.id && t.bloqueos.find((x) => x.id === b.id);
    if (existente) Object.assign(existente, b);
    else t.bloqueos.push({ ...b, id: nuevoId(), creado: new Date() });
    emitir(nid);
  },
  async borrarBloqueo(nid, id) {
    await esperar(300);
    const t = tienda(nid);
    t.bloqueos = t.bloqueos.filter((x) => x.id !== id);
    emitir(nid);
  },

  escucharMensajes(nid, cb) {
    const t = tienda(nid);
    return escuchar(nid, () => cb(copia(t.mensajes).sort((a, b) => b.creado - a.creado).slice(0, 300)));
  },
  async pedirQr(nid) {
    const t = tienda(nid);
    const { default: QR } = await import('qrcode');
    const qr = await QR.toDataURL(`demo-turnos-${nid}-${Date.now()}`, { margin: 1, width: 360 });
    Object.assign(t.whatsapp, { estado: 'esperando_qr', qr, latido: new Date(), actualizado: new Date() });
    emitir(nid);
    setTimeout(() => {
      Object.assign(t.whatsapp, { estado: 'conectado', qr: null, numero: '5491155550000', latido: new Date(), conectadoEn: new Date() });
      t.negocio.whatsapp = { ...t.negocio.whatsapp, conectado: true };
      t.mensajes.filter((m) => m.estado === 'pendiente' && m.enviarEn <= new Date()).forEach((m) => despachar(t, m, 800));
      emitir(nid);
    }, 15000);
  },
  escucharWhatsApp(nid, cb) {
    const t = tienda(nid);
    return escuchar(nid, () => cb(t.whatsapp ? copia(t.whatsapp) : null));
  },

  registroDeMeta: async () => ({ demo: true }),
  async conectarCelular({ negocioId }) {
    await esperar(1600);
    const numero = '+54 9 11 5555-0000';
    pasarAMeta(negocioId, { phoneNumberId: '100000000000001', wabaId: '200000000000002', numeroMeta: numero, enCelular: true });
    return { numero, avisosA: `${location.origin}/api/whatsapp`, tokenVence: null, enCelular: true };
  },
  async conectarMeta({ negocioId, phoneNumberId, wabaId, token }) {
    await esperar(1200);
    if (!/^\d{6,30}$/.test(String(phoneNumberId ?? '').trim())) throw new ErrorDeDatos('El identificador del número son solo dígitos', 'functions/invalid-argument');
    if (!/^\d{6,30}$/.test(String(wabaId ?? '').trim())) throw new ErrorDeDatos('El identificador de la cuenta de WhatsApp Business son solo dígitos', 'functions/invalid-argument');
    if (String(token ?? '').trim().length < 40) throw new ErrorDeDatos('Ese token no parece completo', 'functions/invalid-argument');
    pasarAMeta(negocioId, { phoneNumberId: phoneNumberId.trim(), wabaId: wabaId.trim(), numeroMeta: '+54 9 11 5555-0000', enCelular: false });
    return { numero: '+54 9 11 5555-0000', avisosA: `${location.origin}/api/whatsapp`, tokenVence: null, enCelular: false };
  },
  async usarWhatsAppWeb({ negocioId }) {
    await esperar(600);
    const t = tienda(negocioId);
    negocios[negocioId].whatsapp = { ...negocios[negocioId].whatsapp, via: 'web', phoneNumberId: '', wabaId: '', numeroMeta: '', enCelular: false, conectado: false, falla: null };
    t.whatsapp = { estado: 'sin_vincular', qr: null };
    t.mensajes.filter((m) => m.estado === 'pendiente').forEach((m) => (m.via = 'web'));
    emitirNegocios(negocioId);
    return { ok: true };
  },

  escucharCobros(nid, cb) {
    const t = tienda(nid);
    return escuchar(nid, () => cb(copia(t.cobros)));
  },
  escucharTransferencias(nid, cb) {
    const t = tienda(nid);
    const ficha = ({ turno, cobro, inicio, creado, vence, avisado }) => ({ ...turno, inicio, tipo: cobro.tipo, monto: cobro.monto, creado, vence, avisado });
    return escuchar(nid, () => cb(copia(Object.fromEntries(Object.values(t.apartados).filter((a) => a.estado !== 'cancelado').map((a) => [a.turno.id, ficha(a)])))));
  },
  async conectarMercadoPago({ negocioId }) {
    await esperar(800);
    return conectarEnDemo(negocioId, 'TU_NEGOCIO');
  },
  async guardarTokenMercadoPago({ negocioId, token }) {
    await esperar(800);
    if (!/^APP_USR-[\w-]{20,200}$/.test(String(token ?? '').trim())) throw new ErrorDeDatos('Ese token no parece completo. Copialo de nuevo: empieza con APP_USR-.', 'functions/invalid-argument');
    return conectarEnDemo(negocioId, 'TU_NEGOCIO');
  },
  async desconectarMercadoPago({ negocioId }) {
    await esperar(400);
    const cobros = ajustesDeCobro(negocios[negocioId]);
    negocios[negocioId].cobros = { ...cobros, conectado: false, recargo: false, modo: esTransferencia(cobros) ? cobros.modo : 'no' };
    tienda(negocioId).cobros = {};
    emitirNegocios(negocioId);
    return { ok: true };
  },
  async guardarCobros({ negocioId, via, alias, titular, espera, modo, tipo, valor, devolver, recargo }) {
    await esperar(400);
    const n = negocios[negocioId];
    const v = Math.round(Number(valor));
    if (!MODOS_COBRO.includes(modo) || !['porcentaje', 'monto'].includes(tipo)) throw new ErrorDeDatos('Revisá cómo querés cobrar', 'functions/invalid-argument');
    if (modo === 'sena' && tipo === 'porcentaje' && !(v >= 5 && v <= 100)) throw new ErrorDeDatos('La seña va del 5 al 100 % del precio', 'functions/invalid-argument');
    if (modo === 'sena' && tipo === 'monto' && !(v >= 100)) throw new ErrorDeDatos('La seña tiene que ser de $100 o más', 'functions/invalid-argument');
    if (modo !== 'no' && via === 'transferencia' && !leerAlias(alias)) throw new ErrorDeDatos('Revisá el alias', 'functions/invalid-argument');
    if (modo !== 'no' && via !== 'transferencia' && !ajustesDeCobro(n).conectado) throw new ErrorDeDatos('Primero conectá tu cuenta de Mercado Pago');
    n.cobros = { ...ajustesDeCobro(n), via, alias: leerAlias(alias) ?? ajustesDeCobro(n).alias, titular, espera, modo, tipo, valor: v, devolver: devolver !== false, recargo: recargo === true };
    emitirNegocios(negocioId);
    return { cobros: n.cobros };
  },

  escucharAgente(nid, cb) {
    const t = tienda(nid);
    return escuchar(nid, () => cb(copia(t.agente)));
  },
  async guardarAgente(nid, cambios) {
    await esperar(300);
    Object.assign(tienda(nid).agente, cambios);
    emitir(nid);
  },
  escucharIgnorados(nid, cb) {
    const t = tienda(nid);
    return escuchar(nid, () => cb({ ...t.ignorados }));
  },
  async ignorarContacto({ negocioId, telefono, nombre, quitar }) {
    await esperar(300);
    const t = tienda(negocioId);
    const numero = numeroDeContacto(telefono, t.negocio.pais ?? '54');
    if (!numero) throw new ErrorDeDatos('Revisá el número: va con código de área, y con + y código de país si es de afuera', 'functions/invalid-argument');
    if (quitar) delete t.ignorados[numero];
    else {
      t.ignorados[numero] = String(nombre ?? '').trim().slice(0, 60);
      if (t.conversaciones[numero]) Object.assign(t.conversaciones[numero], { atiende: 'agente', motivo: '', sinLeer: 0 });
    }
    emitir(negocioId);
    return { telefono: numero };
  },
  async guardarClaveGemini({ negocioId, clave }) {
    await esperar(900);
    const limpia = String(clave ?? '').trim();
    if (limpia.length < 20 || /\s/.test(limpia)) throw new ErrorDeDatos('Esa clave no parece completa. Copiala de nuevo desde Google AI Studio.', 'functions/invalid-argument');
    Object.assign(tienda(negocioId).agente, { claveCargada: true, terminaEn: limpia.slice(-4), ultimoError: null });
    emitir(negocioId);
    return { ok: true };
  },
  async quitarClaveGemini({ negocioId }) {
    await esperar(400);
    Object.assign(tienda(negocioId).agente, { claveCargada: false, terminaEn: '', activo: false });
    emitir(negocioId);
    return { ok: true };
  },
  async probarAgente({ negocioId, texto, foto, reiniciar }) {
    const t = tienda(negocioId);
    if (reiniciar) {
      t.prueba = null;
      return { mensajes: [] };
    }
    await esperar(1100);
    if (!t.agente.claveCargada) throw new ErrorDeDatos('Primero conectá Gemini');
    t.prueba ??= {};
    const respuesta = foto && !texto ? 'Gracias por la foto. Contame qué te gustaría hacerte y te busco un turno.' : respuestaDePrueba(t, t.prueba, texto ?? '');
    return { mensajes: [{ texto: respuesta }], ficha: { atiende: 'agente', motivo: '', resumen: t.prueba.resumen ?? '' } };
  },

  escucharConversaciones(nid, cb) {
    const t = tienda(nid);
    return escuchar(nid, () => cb(copia(Object.values(t.conversaciones)).sort((a, b) => b.actualizado - a.actualizado)));
  },
  escucharCharla(nid, telefono, cb) {
    const t = tienda(nid);
    return escuchar(nid, () => cb(copia(t.charlas[telefono] ?? [])));
  },
  async marcarLeida(nid, telefono) {
    const c = tienda(nid).conversaciones[telefono];
    if (c && c.sinLeer) {
      c.sinLeer = 0;
      emitir(nid);
    }
  },
  async atenderYo(nid, telefono) {
    await esperar(250);
    Object.assign(tienda(nid).conversaciones[telefono], { atiende: 'persona', personaDesde: new Date(), sinLeer: 0 });
    emitir(nid);
  },
  async devolverAlAsistente(nid, telefono) {
    await esperar(250);
    Object.assign(tienda(nid).conversaciones[telefono], { atiende: 'agente', motivo: '', sinLeer: 0 });
    emitir(nid);
  },
  async responderConversacion({ negocioId, telefono, texto }) {
    await esperar(600);
    const t = tienda(negocioId);
    const c = t.conversaciones[telefono];
    if (!c) throw new ErrorDeDatos('No encontramos esa conversación', 'functions/not-found');
    const limpio = String(texto ?? '').trim();
    if (!limpio) throw new ErrorDeDatos('Escribí un mensaje', 'functions/invalid-argument');
    const ahora = new Date();
    t.charlas[telefono].push({ id: nuevoId(), de: 'persona', texto: limpio, creado: ahora });
    Object.assign(c, { atiende: 'persona', personaDesde: ahora, sinLeer: 0, ultimoTexto: limpio.slice(0, 200), ultimoDe: 'persona', actualizado: ahora });
    const via = viaDe(t.negocio) ?? 'web';
    const msj = { id: nuevoId(), turnoId: null, tipo: 'chat', via, telefono, nombre: c.nombre, texto: limpio, plantilla: null, estado: 'pendiente', modo: 'texto', intentos: 0, enviarEn: ahora, proximoIntento: ahora, creado: ahora, enviadoEn: null, error: null };
    t.mensajes.push(msj);
    despachar(t, msj, 900);
    emitir(negocioId);
    return { ok: true };
  }
};
