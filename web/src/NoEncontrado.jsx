import { useLayoutEffect } from 'react';
import { aplicarTema } from './tema.js';
import { Vacio } from './ui/index.jsx';

export default function NoEncontrado() {
  useLayoutEffect(() => aplicarTema({ marca: '#5B6B8C', tema: 'claro' }), []);
  return (
    <main className="pantalla-centro">
      <Vacio icono="event_busy" titulo="No encontramos esta página">
        Revisá el link que te pasaron. Si lo copiaste de WhatsApp, abrilo de nuevo desde el mensaje.
      </Vacio>
    </main>
  );
}
