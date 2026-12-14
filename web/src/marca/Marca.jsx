import { useId } from 'react';
import './marca.css';

// Saturno como reloj: las agujas marcan las 10:10 y dibujan el tilde de turno confirmado.
export function Simbolo({ tam = 40, className = '' }) {
  const id = useId();
  return (
    <svg className={`simbolo ${className}`} width={tam} height={tam} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
        <rect width="48" height="48" fill="#fff" />
        <path d="M2.4 24a21.6 6.4 0 0 0 43.2 0" transform="rotate(-20 24 24)" stroke="#000" strokeWidth="6.4" />
      </mask>
      <path className="simbolo-anillo" d="M2.4 24a21.6 6.4 0 0 1 43.2 0" transform="rotate(-20 24 24)" strokeWidth="3" strokeLinecap="round" />
      <g mask={`url(#${id})`}>
        <circle cx="24" cy="23.4" r="14" className="simbolo-planeta" />
        <path className="simbolo-agujas" d="m18.2 19.4 5.2 5 7.4-9.2" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <path className="simbolo-anillo" d="M2.4 24a21.6 6.4 0 0 0 43.2 0" transform="rotate(-20 24 24)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export default function Marca({ tam = 40, className = '' }) {
  return (
    <span className={`marca ${className}`} role="img" aria-label="Sa-Turno" style={{ '--tam-marca': `${tam}px` }}>
      <Simbolo tam={tam} />
      <span className="marca-texto" aria-hidden="true">
        Sa<i />Turno
      </span>
    </span>
  );
}
