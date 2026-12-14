import { useLayoutEffect } from 'react';
import { enlace } from './ejemplo.js';
import { aplicarMarca } from './marca/tema.js';
import { Boton, Vacio } from './ui/index.jsx';

export default function NoEncontrado() {
  useLayoutEffect(() => aplicarMarca('Página no encontrada'), []);
  return (
    <main className="pantalla-centro">
      <Vacio
        icono="event_busy"
        titulo="No encontramos esta página"
        accion={
          <Boton como="a" variante="tonal" href={enlace('/')}>
            Ir a Sa-Turno
          </Boton>
        }
      >
        Revisá el link que te pasaron. Si lo copiaste de WhatsApp, abrilo de nuevo desde el mensaje.
      </Vacio>
    </main>
  );
}
