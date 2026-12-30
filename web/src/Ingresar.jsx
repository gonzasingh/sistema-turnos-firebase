import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { datos } from './datos/index.js';
import Login from './Login.jsx';
import saturnoDeDia from './home/objetos/saturno-dia.webp';
import saturnoDeNoche from './home/objetos/saturno-noche.webp';
import Marca from './marca/Marca.jsx';
import { useMarca } from './marca/tema.js';
import { Boton, Girador, Vacio } from './ui/index.jsx';

export const destinoDe = (usuario) => {
  if (usuario?.rol === 'admin') return '/admin';
  return usuario?.negocioId && usuario.negocioId !== '*' ? `/${usuario.negocioId}/panel` : null;
};

export default function Ingresar() {
  const [usuario, setUsuario] = useState(undefined);
  useEffect(() => datos.sesion(setUsuario), []);
  const [modo, alternar] = useMarca('Ingresar a Sa-Turno');

  if (usuario === undefined) {
    return (
      <div className="pantalla-centro">
        <Girador tam={48} />
      </div>
    );
  }
  const destino = destinoDe(usuario);
  if (destino) return <Navigate to={destino} replace />;
  if (usuario) {
    return (
      <main className="pantalla-centro">
        <Vacio icono="lock" titulo="Tu usuario no tiene un turnero asignado" accion={<Boton variante="tonal" onClick={datos.salir}>Entrar con otro usuario</Boton>}>
          Pedile a quien te dio el acceso que lo revise.
        </Vacio>
      </main>
    );
  }
  return (
    <Login
      fondo={modo === 'oscuro' ? saturnoDeNoche : saturnoDeDia}
      modo={modo}
      alCambiarModo={alternar}
      titulo="Entrá a tu panel"
      marca={
        <Link to="/" className="login-marca">
          <Marca tam={44} />
        </Link>
      }
      pie={
        <p className="login-pie t-cuerpo">
          ¿Todavía no tenés turnero? <Link to="/?pedir">Pedilo acá</Link>
        </p>
      }
    />
  );
}
