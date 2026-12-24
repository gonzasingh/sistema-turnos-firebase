import { ISOTIPO } from '../../../compartido/isotipo.js';
import './marca.css';

export function Isotipo({ alto = 28, className = '' }) {
  return (
    <svg className={`isotipo ${className}`} width={(alto * 1300.2) / 842.9} height={alto} viewBox="0 0 1300.2 842.9" aria-hidden="true">
      <path fill="currentColor" fillRule="evenodd" d={ISOTIPO} />
    </svg>
  );
}

export default function Marca({ tam = 40, className = '' }) {
  return (
    <span className={`marca ${className}`} role="img" aria-label="Sa-Turno" style={{ '--tam-marca': `${tam}px` }}>
      <Isotipo alto={tam * 0.74} />
      <span className="marca-texto" aria-hidden="true">
        Sa-Turno
      </span>
    </span>
  );
}
