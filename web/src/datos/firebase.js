import { initializeApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  connectFirestoreEmulator
} from 'firebase/firestore';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, connectAuthEmulator } from 'firebase/auth';
import { getFunctions, httpsCallable, httpsCallableFromURL } from 'firebase/functions';
import { getDoc } from 'firebase/firestore';
import { ocupadoVigente } from '../../../compartido/agenda.js';
import { instante, sumarDias } from '../../../compartido/fechas.js';
import { correoDe } from '../../../compartido/negocio.js';
import { porOrden } from '../../../compartido/planes.js';

const app = initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
});

const db = getFirestore(app);
const auth = getAuth(app);
const funciones = getFunctions(app, 'southamerica-east1');

// Para probar en la compu sin tocar los datos reales (npm run dev -- --mode emulador).
if (import.meta.env.VITE_EMULADORES) {
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}

// Por defecto las operaciones las atiende api/ en el mismo dominio. Con VITE_CLOUD_FUNCTIONS=1 van a Firebase.
const llamar = (nombre) => async (data) => {
  const llamada = import.meta.env.VITE_CLOUD_FUNCTIONS
    ? httpsCallable(funciones, nombre)
    : httpsCallableFromURL(funciones, `${location.origin}/api/${nombre}`);
  return (await llamada(data)).data;
};
const col = (nid, nombre) => collection(db, 'negocios', nid, nombre);
const lista = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));


function slug(texto) {
  return String(texto)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'item';
}

export const datos = {
  modo: 'firebase',

  // cb(null) cuando no existe.
  escucharNegocio(nid, cb, alFallar) {
    return onSnapshot(doc(db, 'negocios', nid), (s) => cb(s.exists() ? { ...s.data(), id: s.id } : null), alFallar);
  },
  // Solo el administrador puede listar.
  escucharNegocios(cb, alFallar) {
    return onSnapshot(collection(db, 'negocios'), (snap) => cb(lista(snap).sort((a, b) => String(a.nombre).localeCompare(b.nombre))), alFallar);
  },
  escucharAccesos(cb, alFallar) {
    return onSnapshot(collection(db, 'usuarios'), (snap) => cb(lista(snap)), alFallar);
  },
  guardarNegocio: (nid, cambios) => updateDoc(doc(db, 'negocios', nid), { ...cambios, actualizado: serverTimestamp() }),
  pausarNegocio: (nid, activo) => updateDoc(doc(db, 'negocios', nid), { activo, actualizado: serverTimestamp() }),
  cambiarPlan: (nid, plan) => updateDoc(doc(db, 'negocios', nid), { plan, actualizado: serverTimestamp() }),
  crearNegocio: llamar('crearNegocio'),
  definirAcceso: llamar('definirAcceso'),
  eliminarNegocio: llamar('eliminarNegocio'),

  pedirTurnero: llamar('pedirTurnero'),
  escucharPedidos(cb, alFallar) {
    return onSnapshot(query(collection(db, 'pedidos'), orderBy('creado', 'desc'), limit(100)), (snap) => cb(lista(snap)), alFallar);
  },
  borrarPedido: (id) => deleteDoc(doc(db, 'pedidos', id)),

  escucharCatalogo(nid, cb, alFallar) {
    const estado = { servicios: null, equipo: null, bloqueos: null };
    const emitir = () => {
      if (estado.servicios && estado.equipo && estado.bloqueos) cb({ ...estado });
    };
    const subs = ['servicios', 'equipo', 'bloqueos'].map((nombre) =>
      onSnapshot(
        col(nid, nombre),
        (snap) => {
          estado[nombre] = nombre === 'bloqueos' ? lista(snap) : lista(snap).sort(porOrden);
          emitir();
        },
        alFallar
      )
    );
    return () => subs.forEach((s) => s());
  },

  escucharOcupados(nid, desde, hasta, cb) {
    return onSnapshot(query(col(nid, 'ocupados'), where('fecha', '>=', desde), where('fecha', '<=', hasta)), (snap) =>
      cb(new Set(snap.docs.filter((d) => ocupadoVigente(d.data())).map((d) => d.id)))
    );
  },

  reservar: llamar('reservar'),
  verTurno: llamar('verTurno'),
  cambiarTurno: llamar('cambiarTurno'),
  cancelarTurno: llamar('cancelarTurno'),
  avisarTransferencia: llamar('avisarTransferencia'),
  confirmarTransferencia: llamar('confirmarTransferencia'),
  corregirNeto: llamar('corregirNeto'),
  completarNetos: llamar('completarNetos'),
  reintentarMensaje: llamar('reintentarMensaje'),
  // { negocioId, de: 'mensajes' | 'chats' | 'cancelados', ids } o con cuales: 'pasados', 'fallidos' (solo mensajes) o 'todos'.
  borrarRegistros: llamar('borrarRegistros'),
  calendarioDelNegocio: llamar('calendarioDelNegocio'),

  claveDeAvisos: llamar('claveDeAvisos'),
  guardarDispositivo: llamar('guardarDispositivo'),
  quitarDispositivo: llamar('quitarDispositivo'),
  probarDispositivo: llamar('probarDispositivo'),

  sesion(cb) {
    return onAuthStateChanged(auth, async (u) => {
      if (!u) return cb(null);
      const perfil = await getDoc(doc(db, 'usuarios', u.uid)).catch(() => null);
      cb({ uid: u.uid, email: u.email, ...(perfil?.exists() ? perfil.data() : {}) });
    });
  },
  ingresar: (usuario, clave) => signInWithEmailAndPassword(auth, correoDe(usuario), clave),
  salir: () => signOut(auth),
  recuperarClave: (email) => sendPasswordResetEmail(auth, email),

  escucharTurnos(nid, desde, hasta, cb, alFallar) {
    return onSnapshot(
      query(col(nid, 'turnos'), where('fecha', '>=', desde), where('fecha', '<=', hasta)),
      (snap) => cb(lista(snap).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora - b.hora)),
      alFallar
    );
  },
  turnosCancelados: async (nid) => lista(await getDocs(query(col(nid, 'turnos'), where('estado', '==', 'cancelado')))),
  marcarVisto: (nid, id) => updateDoc(doc(db, 'negocios', nid, 'turnos', id), { visto: true }),
  cambiarEstado: (nid, id, estado) => updateDoc(doc(db, 'negocios', nid, 'turnos', id), { estado, visto: true }),
  marcarRecordado: (nid, id) => updateDoc(doc(db, 'negocios', nid, 'turnos', id), { recordado: true }),
  cobrarTurno: llamar('cobrarTurno'),
  quitarCobro: llamar('quitarCobro'),
  // Turnos posteriores a hasta que dejaron una seña o pagaron entre desde y hasta.
  escucharAdelantados(nid, desde, hasta, zona, cb, alFallar) {
    const partes = { sena: [], pago: [] };
    const subs = Object.keys(partes).map((campo) =>
      onSnapshot(
        query(col(nid, 'turnos'), where(`${campo}.cuando`, '>=', instante(desde, 0, zona)), where(`${campo}.cuando`, '<', instante(sumarDias(hasta, 1), 0, zona))),
        (snap) => {
          partes[campo] = lista(snap).filter((t) => t.fecha > hasta);
          cb([...new Map([...partes.sena, ...partes.pago].map((t) => [t.id, t])).values()]);
        },
        alFallar
      )
    );
    return () => subs.forEach((s) => s());
  },

  escucharCaja(nid, desde, hasta, cb, alFallar) {
    return onSnapshot(
      query(col(nid, 'caja'), where('fecha', '>=', desde), where('fecha', '<=', hasta)),
      (snap) => cb(lista(snap).sort((a, b) => b.fecha.localeCompare(a.fecha))),
      alFallar
    );
  },
  guardarMovimiento: (nid, m) => setDoc(doc(col(nid, 'caja')), { ...m, creado: serverTimestamp() }),
  borrarMovimiento: (nid, id) => deleteDoc(doc(db, 'negocios', nid, 'caja', id)),
  escucharComisiones(nid, cb, alFallar) {
    return onSnapshot(doc(db, 'negocios', nid, 'ajustes', 'caja'), (s) => cb(s.data()?.comisiones ?? {}), alFallar);
  },
  guardarComisiones: (nid, comisiones) => setDoc(doc(db, 'negocios', nid, 'ajustes', 'caja'), { comisiones, actualizado: serverTimestamp() }),

  escucharClientes(nid, cb, alFallar) {
    return onSnapshot(query(col(nid, 'clientes'), orderBy('ultimoTurno', 'desc'), limit(1000)), (snap) => cb(lista(snap)), alFallar);
  },
  async turnosDeCliente(nid, telefono) {
    const snap = await getDocs(query(col(nid, 'turnos'), where('clienteId', '==', telefono)));
    return lista(snap).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.hora - a.hora);
  },
  guardarNotas: (nid, telefono, notas) => updateDoc(doc(db, 'negocios', nid, 'clientes', telefono), { notas }),

  async guardarServicio(nid, s) {
    const id = s.id ?? `${slug(s.nombre)}-${Date.now().toString(36).slice(-4)}`;
    const { id: _, ...resto } = s;
    await setDoc(doc(db, 'negocios', nid, 'servicios', id), { activo: true, ...resto, actualizado: serverTimestamp() }, { merge: true });
    return id;
  },
  borrarServicio: (nid, id) => deleteDoc(doc(db, 'negocios', nid, 'servicios', id)),

  async guardarPersona(nid, p) {
    const id = p.id ?? `${slug(p.nombre)}-${Date.now().toString(36).slice(-4)}`;
    const { id: _, ...resto } = p;
    await setDoc(doc(db, 'negocios', nid, 'equipo', id), { activo: true, ...resto, actualizado: serverTimestamp() }, { merge: true });
    return id;
  },
  borrarPersona: (nid, id) => deleteDoc(doc(db, 'negocios', nid, 'equipo', id)),
  guardarHorario: (nid, personaId, horario) => updateDoc(doc(db, 'negocios', nid, 'equipo', personaId), { horario }),

  async guardarBloqueo(nid, b) {
    const ref = b.id ? doc(db, 'negocios', nid, 'bloqueos', b.id) : doc(col(nid, 'bloqueos'));
    const { id: _, ...resto } = b;
    await setDoc(ref, { ...resto, creado: serverTimestamp() }, { merge: true });
    return ref.id;
  },
  borrarBloqueo: (nid, id) => deleteDoc(doc(db, 'negocios', nid, 'bloqueos', id)),

  escucharMensajes(nid, cb, alFallar) {
    return onSnapshot(query(col(nid, 'mensajes'), orderBy('creado', 'desc'), limit(300)), (snap) => cb(lista(snap)), alFallar);
  },
  // El servicio de WhatsApp Web ve el pedido y genera el código.
  pedirQr: (nid) => updateDoc(doc(db, 'negocios', nid), { 'whatsapp.pedidoQr': Date.now(), actualizado: serverTimestamp() }),
  escucharWhatsApp(nid, cb, alFallar) {
    return onSnapshot(doc(db, 'negocios', nid, 'privado', 'whatsapp'), (snap) => cb(snap.exists() ? snap.data() : null), alFallar);
  },
  // La API oficial de Meta: el token se guarda cifrado en el servidor.
  conectarMeta: llamar('conectarMeta'),
  registroDeMeta: llamar('registroDeMeta'),
  conectarCelular: llamar('conectarCelular'),
  usarWhatsAppWeb: llamar('usarWhatsAppWeb'),

  // El asistente con Gemini. La clave nunca vuelve al navegador: solo se sabe si está cargada y cómo termina.
  escucharAgente(nid, cb, alFallar) {
    return onSnapshot(doc(db, 'negocios', nid, 'ajustes', 'agente'), (s) => cb(s.data() ?? {}), alFallar);
  },
  guardarAgente: (nid, cambios) => setDoc(doc(db, 'negocios', nid, 'ajustes', 'agente'), { ...cambios, actualizado: serverTimestamp() }, { merge: true }),
  // A quién no le contesta: { [telefono]: nombre }.
  escucharIgnorados(nid, cb, alFallar) {
    return onSnapshot(doc(db, 'negocios', nid, 'ajustes', 'ignorados'), (s) => cb(s.data()?.contactos ?? {}), alFallar);
  },
  ignorarContacto: llamar('ignorarContacto'),
  guardarClaveGemini: llamar('guardarClaveGemini'),
  quitarClaveGemini: llamar('quitarClaveGemini'),
  probarAgente: llamar('probarAgente'),

  // Las charlas de WhatsApp. Las de la prueba del panel no se listan.
  escucharConversaciones(nid, cb, alFallar) {
    return onSnapshot(
      query(col(nid, 'conversaciones'), orderBy('actualizado', 'desc'), limit(100)),
      (snap) => cb(lista(snap).filter((c) => !c.prueba)),
      alFallar
    );
  },
  escucharCharla(nid, telefono, cb, alFallar) {
    return onSnapshot(
      query(collection(db, 'negocios', nid, 'conversaciones', telefono, 'mensajes'), orderBy('creado', 'desc'), limit(80)),
      (snap) => cb(lista(snap).reverse()),
      alFallar
    );
  },
  marcarLeida: (nid, telefono) => updateDoc(doc(db, 'negocios', nid, 'conversaciones', telefono), { sinLeer: 0 }),
  atenderYo: (nid, telefono) =>
    updateDoc(doc(db, 'negocios', nid, 'conversaciones', telefono), { atiende: 'persona', personaDesde: serverTimestamp(), sinLeer: 0 }),
  devolverAlAsistente: (nid, telefono) => updateDoc(doc(db, 'negocios', nid, 'conversaciones', telefono), { atiende: 'agente', motivo: '', sinLeer: 0 }),
  responderConversacion: llamar('responderConversacion'),

  // La seña con Mercado Pago. El token queda cifrado en el servidor: acá solo se ve qué cuenta está conectada.
  escucharCobros(nid, cb, alFallar) {
    return onSnapshot(doc(db, 'negocios', nid, 'ajustes', 'cobros'), (s) => cb(s.data() ?? {}), alFallar);
  },
  // Las reservas que esperan que el negocio vea la transferencia: { [turnoId]: datos }. Las escribe el servidor.
  escucharTransferencias(nid, cb, alFallar) {
    return onSnapshot(doc(db, 'negocios', nid, 'ajustes', 'transferencias'), (s) => cb(s.data()?.lista ?? {}), alFallar);
  },
  conectarMercadoPago: llamar('conectarMercadoPago'),
  guardarTokenMercadoPago: llamar('guardarTokenMercadoPago'),
  desconectarMercadoPago: llamar('desconectarMercadoPago'),
  guardarCobros: llamar('guardarCobros')
};
