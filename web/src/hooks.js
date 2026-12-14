import { useEffect, useState } from 'react';
import { useAvisos } from './ui/index.jsx';
import { datos } from './datos/index.js';
import { mensajeDeError } from './datos/errores.js';
import { ahoraEn } from '../../compartido/fechas.js';

export function useCatalogo(negocioId) {
  const [catalogo, setCatalogo] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    setCatalogo(null);
    return datos.escucharCatalogo(negocioId, setCatalogo, (e) => setError(mensajeDeError(e)));
  }, [negocioId]);
  return { catalogo, error };
}

export function useAhora(zona, cada = 30000) {
  const [ahora, setAhora] = useState(() => ahoraEn(zona));
  useEffect(() => {
    const t = setInterval(() => setAhora(ahoraEn(zona)), cada);
    return () => clearInterval(t);
  }, [zona, cada]);
  return ahora;
}

export function leerGuardado(clave, porDefecto) {
  try {
    const v = localStorage.getItem(clave);
    return v ? JSON.parse(v) : porDefecto;
  } catch {
    return porDefecto;
  }
}

export function guardar(clave, valor) {
  try {
    if (valor == null) localStorage.removeItem(clave);
    else localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    return;
  }
}

export function useCopiar() {
  const avisar = useAvisos();
  return async (texto, aviso) => {
    try {
      await navigator.clipboard.writeText(texto);
      avisar(aviso, { icono: 'content_copy' });
    } catch {
      avisar('No se pudo copiar. Seleccionalo a mano.', { tono: 'error' });
    }
  };
}
