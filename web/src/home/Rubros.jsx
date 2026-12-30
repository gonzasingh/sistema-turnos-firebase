import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Boton, Icono } from '../ui/index.jsx';
import { useLente } from '../ui/lente.js';
import { duracionTexto } from '../../../compartido/fechas.js';
import { SUGERIDOS } from '../../../compartido/sugeridos.js';
import { RUBROS } from '../../../compartido/vocabulario.js';

const IDS = Object.keys(RUBROS);

export default function Rubros({ rubro, alElegir, alPedir }) {
  const tira = useRef(null);
  const lupa = useRef(null);
  const propio = useRef(null);
  const destino = useRef(null);
  const reposo = useRef(0);
  const [ancho, setAncho] = useState(0);
  useLente(lupa, { canto: 30, fuerza: 50, desenfoque: 0, color: '', alMover: true });

  const boton = (id) => tira.current.querySelector(`[data-rubro="${id}"]`);

  const centrar = (id, suave) => {
    const t = tira.current;
    const b = boton(id);
    destino.current = id;
    t.scrollTo({
      left: b.offsetLeft + b.offsetWidth / 2 - t.clientWidth / 2,
      behavior: suave && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant'
    });
  };

  const elegir = (id) => {
    propio.current = id;
    alElegir(id);
    centrar(id, true);
  };

  const mover = (paso) => {
    const id = IDS[(IDS.indexOf(rubro) + paso + IDS.length) % IDS.length];
    elegir(id);
    return id;
  };

  const leer = () => {
    const medio = tira.current.scrollLeft + tira.current.clientWidth / 2;
    const cerca = [...tira.current.children].map((b) => [Math.abs(b.offsetLeft + b.offsetWidth / 2 - medio), b.dataset.rubro]).sort((a, b) => a[0] - b[0])[0][1];
    if (cerca === propio.current) return;
    propio.current = cerca;
    alElegir(cerca);
  };

  const girar = () => {
    if (!lupa.current) return;
    lupa.current.dataset.gira = '';
    clearTimeout(reposo.current);
    reposo.current = setTimeout(() => {
      delete lupa.current.dataset.gira;
      destino.current = null;
      leer();
    }, 220);
    if (!destino.current) leer();
  };

  const teclas = (e) => {
    const paso = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!paso) return;
    e.preventDefault();
    boton(mover(paso)).focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    setAncho(boton(rubro).offsetWidth);
    if (propio.current === rubro) return;
    propio.current = rubro;
    centrar(rubro, false);
  }, [rubro]);

  useEffect(() => {
    const acomodar = () => {
      if (!tira.current) return;
      setAncho(boton(propio.current).offsetWidth);
      centrar(propio.current, false);
    };
    const mira = new ResizeObserver(acomodar);
    mira.observe(tira.current);
    document.fonts?.ready.then(acomodar);
    return () => {
      mira.disconnect();
      clearTimeout(reposo.current);
    };
  }, []);

  return (
    <section className="rubros" id="rubros">
      <div className="rubros-cabeza">
        <h2 className="titulo-seccion">Arrancás con tu rubro ya armado</h2>
        <p className="texto-suave">Elegí el tuyo. Los servicios vienen cargados con un tiempo sugerido y vos ponés los precios.</p>
      </div>

      <div className="dial">
        <div className="dial-tira" role="radiogroup" aria-label="Rubro" ref={tira} onScroll={girar} onPointerDown={() => (destino.current = null)} onWheel={() => (destino.current = null)} onKeyDown={teclas}>
          {IDS.map((id) => (
            <button key={id} type="button" role="radio" aria-checked={id === rubro} tabIndex={id === rubro ? 0 : -1} data-rubro={id} onClick={() => elegir(id)}>
              {RUBROS[id].titulo}
            </button>
          ))}
        </div>
        <div className="lupa" ref={lupa} style={{ '--palabra': `${ancho}px` }} />
      </div>

      <div className="dial-flechas">
        <button type="button" aria-label="Rubro anterior" onClick={() => mover(-1)}>
          <Icono n="chevron_left" tam={20} />
        </button>
        <button type="button" aria-label="Rubro siguiente" onClick={() => mover(1)}>
          <Icono n="chevron_right" tam={20} />
        </button>
      </div>

      <ul className="rubros-servicios" aria-live="polite">
        {SUGERIDOS[rubro].map((s, i) => (
          <li key={`${rubro}-${s.nombre}`} style={{ '--d': `${Math.round(Math.sqrt(i) * 46)}ms`, '--minutos': s.duracion }}>
            <span>{s.nombre}</span>
            <span className="numeros">{duracionTexto(s.duracion)}</span>
          </li>
        ))}
      </ul>

      <Boton tam="g" className="rubros-boton" onClick={alPedir}>
        {rubro === 'general' ? 'Contanos tu rubro' : `Quiero el de ${RUBROS[rubro].titulo.toLowerCase()}`}
      </Boton>
    </section>
  );
}
