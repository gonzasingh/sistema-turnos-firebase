import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icono } from '../ui/index.jsx';
import { textoDeNovedad } from '../../../compartido/novedades.js';
import { linkWhatsApp } from '../../../compartido/telefono.js';

const TOPE = 14;
const EN_PANTALLA = 9000;
const ICONOS = { nuevo: 'event_available', transferencia: 'payments', cambio: 'event_repeat', cancelacion: 'event_busy' };
const quieto = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const resorte = () => getComputedStyle(document.documentElement).getPropertyValue('--resorte').trim() || 'ease-out';

function useVisible() {
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    const mirar = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', mirar);
    return () => document.removeEventListener('visibilitychange', mirar);
  }, []);
  return visible;
}

export default function Isla({ cola, alVer, alVerTodas, alVaciar }) {
  const visible = useVisible();
  const ultima = cola.at(-1) ?? null;
  const [mostrada, setMostrada] = useState(null);
  const [pausa, setPausa] = useState(false);
  const caja = useRef(null);
  const gota = useRef(null);
  const gotita = useRef(null);
  const borde = useRef(null);
  const contenido = useRef(null);
  const saliendo = useRef(false);
  const arrastre = useRef(null);
  const abierta = Boolean(mostrada);

  const pegar = (si) => caja.current?.toggleAttribute('data-goma', si);

  const medir = () => {
    const { offsetWidth: ancho, offsetHeight: alto } = contenido.current;
    caja.current.style.setProperty('--ancho', `${ancho}px`);
    caja.current.style.setProperty('--alto', `${alto}px`);
    return { ancho, alto };
  };

  const entrar = () => {
    caja.current.showPopover?.();
    const { ancho, alto } = medir();
    if (quieto()) return;
    pegar(true);
    const caida = gota.current.animate(
      [
        { width: '70px', height: '24px', top: '-30px', easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
        { width: '62px', height: '40px', top: '-20px', offset: 0.2, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
        { width: '34px', height: '64px', top: '-6px', offset: 0.42, easing: 'cubic-bezier(0.4, 0, 0.9, 0.7)' },
        { width: '40px', height: '50px', top: `${TOPE + 10}px`, offset: 0.54, easing: 'cubic-bezier(0, 0.4, 0.4, 1)' },
        { width: '66px', height: '36px', top: `${TOPE + 18}px`, offset: 0.62, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
        { width: '52px', height: '46px', top: `${TOPE + 8}px`, offset: 0.69, easing: resorte() },
        { width: `${ancho}px`, height: `${alto}px`, top: `${TOPE}px` }
      ],
      { duration: 1500, fill: 'backwards' }
    );
    borde.current.animate(
      [
        { transform: 'scale(0.3, 0)' },
        { transform: 'scale(1, 1)', offset: 0.2 },
        { transform: 'scale(0.78, 1.5)', offset: 0.42 },
        { transform: 'scale(0.5, 0.8)', offset: 0.56 },
        { transform: 'scale(0.2, 0)', offset: 0.74 },
        { transform: 'scale(0.2, 0)' }
      ],
      { duration: 1500, easing: 'ease-in-out' }
    );
    contenido.current.animate(
      [
        { opacity: 0, filter: 'blur(8px)', transform: 'scale(0.9)' },
        { opacity: 1, filter: 'blur(0)', transform: 'none' }
      ],
      { duration: 360, delay: 1160, fill: 'backwards', easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
    );
    caida.finished.then(() => pegar(false)).catch(() => {});
  };

  const sumar = async (novedad) => {
    if (quieto()) return setMostrada(novedad);
    pegar(true);
    const { offsetHeight: alto } = contenido.current;
    const caida = gotita.current.animate(
      [
        { width: '40px', height: '20px', top: '-26px', easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
        { width: '26px', height: '42px', top: '-12px', offset: 0.45, easing: 'cubic-bezier(0.5, 0, 1, 0.7)' },
        { width: '26px', height: '32px', top: `${TOPE + alto / 2 - 16}px` }
      ],
      { duration: 520 }
    );
    await caida.finished.catch(() => {});
    if (!gota.current) return;
    setMostrada(novedad);
    const golpe = gota.current.animate([{ transform: 'translateX(-50%) scale(1.05, 0.93)' }, { transform: 'translateX(-50%)' }], { duration: 520, easing: resorte() });
    golpe.finished.then(() => pegar(false)).catch(() => {});
  };

  const salir = async () => {
    if (saliendo.current || !caja.current) return;
    saliendo.current = true;
    if (!quieto()) {
      const { offsetWidth: ancho, offsetHeight: alto } = contenido.current;
      pegar(true);
      contenido.current.animate([{ opacity: 1 }, { opacity: 0, filter: 'blur(6px)', transform: 'scale(0.94)' }], { duration: 150, fill: 'forwards', easing: 'ease' });
      borde.current.animate([{ transform: 'scale(0.2, 0)' }, { transform: 'scale(0.6, 1)', offset: 0.6 }, { transform: 'scale(1, 0.8)', offset: 0.82 }, { transform: 'scale(0.4, 0)' }], { duration: 640, easing: 'ease-in-out' });
      await gota.current
        .animate(
          [
            { width: `${ancho}px`, height: `${alto}px`, top: `${TOPE}px`, easing: 'cubic-bezier(0.5, 0, 0.2, 1)' },
            { width: '54px', height: '44px', top: `${TOPE + 6}px`, offset: 0.45, easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)' },
            { width: '34px', height: '56px', top: '-14px', offset: 0.72 },
            { width: '60px', height: '22px', top: '-34px' }
          ],
          { duration: 640, fill: 'forwards' }
        )
        .finished.catch(() => {});
    }
    saliendo.current = false;
    setMostrada(null);
    setPausa(false);
    alVaciar();
  };

  useEffect(() => {
    if (!ultima || !visible || saliendo.current || ultima.clave === mostrada?.clave) return;
    if (mostrada) sumar(ultima);
    else setMostrada(ultima);
  }, [ultima, visible, mostrada === null]);

  useLayoutEffect(() => {
    if (abierta) entrar();
  }, [abierta]);

  useLayoutEffect(() => {
    if (mostrada) medir();
  }, [mostrada?.clave, cola.length]);

  useEffect(() => {
    if (!mostrada || pausa || !visible) return;
    const reloj = setTimeout(salir, EN_PANTALLA);
    return () => clearTimeout(reloj);
  }, [mostrada?.clave, pausa, visible]);

  const texto = mostrada && textoDeNovedad(mostrada.tipo, mostrada.turno);
  const ver = () => {
    alVer(mostrada.turno);
    salir();
  };

  return (
    <>
      <p className="solo-lector" role="status">
        {texto ? `${texto.titulo}. ${texto.detalle}` : ''}
      </p>
      {mostrada && (
        <section
          className="isla"
          popover="manual"
          ref={caja}
          aria-label="Novedad"
          onPointerEnter={(e) => e.pointerType === 'mouse' && setPausa(true)}
          onPointerLeave={() => setPausa(false)}
          onFocus={() => setPausa(true)}
          onBlur={() => setPausa(false)}
          onPointerDown={(e) => (arrastre.current = e.clientY)}
          onPointerMove={(e) => {
            if (arrastre.current === null || e.pointerType === 'mouse' || arrastre.current - e.clientY < 22) return;
            arrastre.current = null;
            salir();
          }}
          onPointerUp={() => (arrastre.current = null)}
          onPointerCancel={() => (arrastre.current = null)}
        >
          <svg width="0" height="0" aria-hidden="true">
            <filter id="isla-goma" x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
              <feGaussianBlur in="SourceGraphic" stdDeviation="8" />
              <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10" />
            </filter>
          </svg>
          <div className="isla-goma" aria-hidden="true">
            <i className="isla-borde" ref={borde} />
            <i className="isla-gotita" ref={gotita} />
            <i className="isla-gota" ref={gota} />
          </div>
          <div className="isla-contenido" ref={contenido}>
            <span className={`isla-icono isla-${mostrada.tipo}`} key={`i-${mostrada.clave}`}>
              <Icono n={ICONOS[mostrada.tipo]} tam={22} />
            </span>
            <button type="button" className="isla-texto" key={`t-${mostrada.clave}`} onClick={ver}>
              <strong>{texto.titulo}</strong>
              <span>{texto.detalle}</span>
            </button>
            <a className="isla-boton" href={linkWhatsApp(mostrada.turno.clienteId)} target="_blank" rel="noreferrer" aria-label="Escribirle por WhatsApp" title="Escribirle por WhatsApp">
              <Icono n="chat" tam={20} />
            </a>
            <button type="button" className="isla-boton" aria-label="Cerrar" title="Cerrar" onClick={salir}>
              <Icono n="close" tam={18} />
            </button>
            {cola.length > 1 && (
              <button
                type="button"
                className="isla-mas numeros"
                onClick={() => {
                  alVerTodas();
                  salir();
                }}
              >
                {cola.length === 2 ? 'Y otra novedad más' : `Y otras ${cola.length - 1} novedades`}
              </button>
            )}
          </div>
        </section>
      )}
    </>
  );
}
