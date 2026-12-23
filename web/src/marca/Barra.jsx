import { useRef } from 'react';
import { BotonModo } from '../ui/index.jsx';
import { useLente } from '../ui/lente.js';
import Marca from './Marca.jsx';

export default function Barra({ como: Como, sobreCielo = false, modo, alCambiarModo, secciones, children, ...enlace }) {
  const ref = useRef(null);
  useLente(ref);
  return (
    <header className="barra-marca" data-cielo={sobreCielo || undefined}>
      <div className="barra-marca-vidrio" ref={ref}>
        <Como className="barra-marca-inicio" {...enlace}>
          <Marca tam={40} />
        </Como>
        {secciones}
        <BotonModo modo={modo} alCambiar={alCambiarModo} />
        {children}
      </div>
    </header>
  );
}
