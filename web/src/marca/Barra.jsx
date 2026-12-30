import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BotonModo } from '../ui/index.jsx';
import { useLente } from '../ui/lente.js';
import Marca from './Marca.jsx';

const PIEZAS = '.barra-marca-inicio, .barra-enlace, .modo, .barra-boton, .barra-hamburguesa';
const DE_COLOR = '.cielo';
const CLARAS = ".cartel, :root[data-tema='claro'] .nota[data-visible] article";

function useFondo(barra) {
  useLayoutEffect(() => {
    let cuadro = 0;
    const mirar = () => {
      cuadro = 0;
      const nodo = barra.current;
      if (!nodo) return;
      const caja = nodo.getBoundingClientRect();
      const y = caja.top + caja.height / 2;
      const debajo = (selector) => [...document.querySelectorAll(selector)].map((n) => n.getBoundingClientRect()).filter((c) => c.top <= y && c.bottom >= y);
      const color = debajo(DE_COLOR);
      const claras = color.length ? debajo(CLARAS) : [];
      let alguna = false;
      nodo.querySelectorAll(PIEZAS).forEach((pieza) => {
        const c = pieza.getBoundingClientRect();
        const cubre = (parte) => (d) => d.left <= c.left + c.width * parte && d.right >= c.right - c.width * parte;
        const sobre = !c.width ? '' : claras.some(cubre(0.25)) ? 'claro' : color.some(cubre(0.5)) ? 'color' : '';
        if (pieza.dataset.sobre !== sobre) pieza.dataset.sobre = sobre;
        alguna ||= sobre === 'color';
      });
      nodo.toggleAttribute('data-color', alguna);
    };
    const pedir = () => (cuadro ||= requestAnimationFrame(mirar));
    mirar();
    const tamanio = new ResizeObserver(pedir);
    tamanio.observe(document.body);
    window.addEventListener('scroll', pedir, { passive: true });
    window.addEventListener('resize', pedir);
    return () => {
      cancelAnimationFrame(cuadro);
      tamanio.disconnect();
      window.removeEventListener('scroll', pedir);
      window.removeEventListener('resize', pedir);
    };
  }, [barra]);
}

function useMenu(cabecera) {
  const [abierto, setAbierto] = useState(false);
  useEffect(() => {
    if (!abierto) return;
    const cerrar = () => setAbierto(false);
    const tecla = (e) => {
      if (e.key !== 'Escape') return;
      cerrar();
      cabecera.current.querySelector('.barra-hamburguesa').focus();
    };
    const afuera = (e) => !cabecera.current.contains(e.target) && cerrar();
    const ancho = window.matchMedia('(min-width: 901px)');
    document.addEventListener('keydown', tecla);
    document.addEventListener('pointerdown', afuera);
    ancho.addEventListener('change', cerrar);
    return () => {
      document.removeEventListener('keydown', tecla);
      document.removeEventListener('pointerdown', afuera);
      ancho.removeEventListener('change', cerrar);
    };
  }, [abierto, cabecera]);
  return [abierto, setAbierto];
}

function Enlaces({ secciones, alTocar }) {
  return secciones.map((s) => (
    <a
      key={s.href}
      className="barra-enlace"
      href={s.href}
      onClick={(e) => {
        alTocar?.();
        s.alIr(e);
      }}
    >
      {s.texto}
    </a>
  ));
}

export default function Barra({ como: Como, modo, alCambiarModo, secciones = [], children, ...inicio }) {
  const cabecera = useRef(null);
  const barra = useRef(null);
  const [abierto, setAbierto] = useMenu(cabecera);
  const conMenu = secciones.length > 0;
  const cerrar = () => setAbierto(false);
  useFondo(barra);
  useLente(barra, { desenfoque: 10, color: 'saturate(1.12)' });

  return (
    <header className="barra-marca" data-menu={conMenu || undefined} ref={cabecera}>
      <div className="barra-marca-vidrio" ref={barra}>
        <Como className="barra-marca-inicio" {...inicio}>
          <Marca tam={40} />
        </Como>
        {conMenu && (
          <nav className="barra-secciones" aria-label="Secciones">
            <Enlaces secciones={secciones} />
          </nav>
        )}
        <div className="barra-acciones">
          <BotonModo modo={modo} alCambiar={alCambiarModo} />
          {children}
        </div>
        {conMenu && (
          <button type="button" className="barra-hamburguesa" aria-expanded={abierto} aria-controls="barra-menu" aria-label={abierto ? 'Cerrar menú' : 'Abrir menú'} onClick={() => setAbierto(!abierto)}>
            <span />
            <span />
          </button>
        )}
      </div>
      {conMenu && (
        <div className="barra-menu" id="barra-menu" data-abierto={abierto || undefined} inert={!abierto}>
          <nav aria-label="Menú">
            <Enlaces secciones={secciones} alTocar={cerrar} />
          </nav>
          <div className="barra-menu-modo">
            <span>Modo oscuro</span>
            <BotonModo modo={modo} alCambiar={alCambiarModo} />
          </div>
          <div className="barra-menu-acciones" onClick={cerrar}>
            {children}
          </div>
        </div>
      )}
    </header>
  );
}
