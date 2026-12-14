import { Icono } from '../ui/index.jsx';
import { linkWhatsApp } from '../../../compartido/telefono.js';

export default function Cabecera({ negocio, children }) {
  const numero = negocio.whatsapp?.numero?.replace(/\D/g, '');
  return (
    <header className="cabecera">
      <div className="cabecera-marca">
        <span className="logo" dangerouslySetInnerHTML={{ __html: negocio.logoSvg ?? '' }} />
        <div className="cabecera-textos">
          <p className="t-titulo cabecera-nombre">{negocio.nombre}</p>
          {negocio.direccion && <p className="t-chico apagado">{negocio.direccion}</p>}
        </div>
      </div>
      {children}
      {numero && (
        <a className="boton boton-tonal boton-c" href={linkWhatsApp(numero)} target="_blank" rel="noreferrer">
          <Icono n="chat" tam={18} />
          <span className="solo-ancho">Escribinos</span>
        </a>
      )}
    </header>
  );
}
