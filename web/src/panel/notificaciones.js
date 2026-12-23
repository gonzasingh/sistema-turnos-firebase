import { useEffect, useRef, useState } from 'react';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { guardar, leerGuardado } from '../hooks.js';
import { esApple, instalada } from '../instalar.js';
import { AJUSTES } from '../../../compartido/novedades.js';

const DEMO = datos.modo === 'demo';
const MEDIO_DIA = 12 * 3600000;
const claveDe = (id) => `turnos:avisos:${id}`;
const compatible = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const permisoActual = () => (compatible ? Notification.permission : 'denied');

export const SOPORTE = DEMO || compatible ? 'si' : esApple && !instalada() ? 'instalar' : 'no';

const aBytes = (texto) => Uint8Array.from(atob(texto.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const iguales = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

function nombreDelDispositivo() {
  const ua = navigator.userAgent;
  if (/android/i.test(ua)) return 'Android';
  if (esApple) return 'iPhone o iPad';
  if (/windows/i.test(ua)) return 'Windows';
  return /mac/i.test(ua) ? 'Mac' : 'Otro';
}

async function suscribirse() {
  await navigator.serviceWorker.register('/sw.js');
  const registro = await navigator.serviceWorker.ready;
  const { clave } = await datos.claveDeAvisos();
  const publica = aBytes(clave);
  const anterior = await registro.pushManager.getSubscription();
  if (anterior) {
    const suya = anterior.options.applicationServerKey;
    if (suya && iguales(new Uint8Array(suya), publica)) return anterior;
    await anterior.unsubscribe();
  }
  return registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publica });
}

async function suscripcionActual() {
  const registro = await navigator.serviceWorker.getRegistration();
  return registro?.pushManager.getSubscription();
}

export function useNotificaciones(negocioId) {
  const [guardado, setGuardado] = useState(() => ({ activo: false, ...leerGuardado(claveDe(negocioId), {}) }));
  const actual = useRef(guardado);
  const [permiso, setPermiso] = useState(permisoActual);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(null);
  const ajustes = { ...AJUSTES, ...guardado.ajustes };
  const activo = guardado.activo && (DEMO || permiso === 'granted');

  const anotar = (cambios) => {
    actual.current = { ...actual.current, ...cambios };
    guardar(claveDe(negocioId), actual.current);
    setGuardado(actual.current);
  };

  const registrar = async (elegidos) => {
    if (DEMO) return;
    const suscripcion = await suscribirse();
    await datos.guardarDispositivo({ negocioId, endpoint: suscripcion.endpoint, claves: suscripcion.toJSON().keys, ajustes: elegidos, nombre: nombreDelDispositivo() });
  };

  const intentar = async (hacer) => {
    setOcupado(true);
    setError(null);
    try {
      return await hacer();
    } catch (e) {
      setError(e.name === 'AbortError' ? 'El navegador no pudo prender los avisos. Probá de nuevo en un rato.' : mensajeDeError(e));
      return false;
    } finally {
      setOcupado(false);
    }
  };

  useEffect(() => {
    if (DEMO || !compatible) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {});
    if (activo && Date.now() - (guardado.sincronizado ?? 0) > MEDIO_DIA) {
      registrar(ajustes)
        .then(() => anotar({ sincronizado: Date.now() }))
        .catch(() => {});
    }
    let estado = null;
    const mirar = () => setPermiso(permisoActual());
    navigator.permissions
      ?.query({ name: 'notifications' })
      .then((e) => {
        estado = e;
        e.addEventListener('change', mirar);
      })
      .catch(() => {});
    return () => estado?.removeEventListener('change', mirar);
  }, [negocioId]);

  const prender = () =>
    intentar(async () => {
      if (!DEMO) {
        const respuesta = await Notification.requestPermission();
        setPermiso(respuesta);
        if (respuesta !== 'granted') return false;
      }
      await registrar(ajustes);
      anotar({ activo: true, sincronizado: Date.now() });
      return true;
    });

  const quitarDelServidor = async () => {
    if (DEMO || !compatible) return;
    const suscripcion = await suscripcionActual();
    if (suscripcion) await datos.quitarDispositivo({ negocioId, endpoint: suscripcion.endpoint });
  };

  const apagar = () =>
    intentar(async () => {
      await quitarDelServidor();
      anotar({ activo: false, sincronizado: 0 });
      return true;
    });

  const ajustar = (cual, si) => {
    const nuevos = { ...ajustes, [cual]: si };
    anotar({ ajustes: nuevos });
    if (activo) intentar(() => registrar(nuevos));
  };

  const probar = () =>
    intentar(async () => {
      if (DEMO) return true;
      const suscripcion = await suscribirse();
      await datos.probarDispositivo({ negocioId, endpoint: suscripcion.endpoint });
      return true;
    });

  const alSalir = async () => {
    if (!activo) return;
    await quitarDelServidor().catch(() => {});
    anotar({ sincronizado: 0 });
  };

  return { activo, permiso, ajustes, ocupado, error, prender, apagar, ajustar, probar, alSalir };
}
