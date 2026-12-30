import { useState } from 'react';
import { datos } from './datos/index.js';
import { mensajeDeError } from './datos/errores.js';
import { Aviso, Boton, BotonModo, Campo } from './ui/index.jsx';

export default function Login({ titulo, detalle, marca, pie, fondo, modo, alCambiarModo }) {
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState(null);

  const entrar = async (e) => {
    e.preventDefault();
    setError(null);
    setAviso(null);
    setEnviando(true);
    try {
      await datos.ingresar(usuario.trim(), clave);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  };

  // Solo quien entra con un email real puede recuperarla solo.
  const recuperar = async () => {
    setError(null);
    if (!usuario.includes('@')) return setAviso('Pedile una clave nueva a quien te dio el acceso.');
    try {
      await datos.recuperarClave(usuario.trim());
      setAviso(`Te mandamos un mail a ${usuario.trim()} para elegir una clave nueva.`);
    } catch (err) {
      setError(mensajeDeError(err));
    }
  };

  return (
    <main className="login cielo">
      {fondo && <img className="login-planeta" src={fondo} alt="" width="1400" height="900" />}
      <BotonModo modo={modo} alCambiar={alCambiarModo} className="login-modo" />
      <form className="login-tarjeta" onSubmit={entrar} noValidate>
        {marca}
        <div className="login-titulos">
          <h1 className="t-titular">{titulo}</h1>
          {detalle && <p className="t-cuerpo apagado">{detalle}</p>}
        </div>
        {datos.modo === 'demo' && <Aviso tono="info">Es una demo: entrá con cualquier usuario y clave, y ves el panel del administrador.</Aviso>}
        <Campo etiqueta="Usuario" autoComplete="username" autoCapitalize="none" spellCheck={false} icono="person" value={usuario} onChange={(e) => setUsuario(e.target.value)} />
        <Campo etiqueta="Clave" type="password" autoComplete="current-password" icono="lock" value={clave} onChange={(e) => setClave(e.target.value)} />
        {error && <Aviso tono="error">{error}</Aviso>}
        {aviso && <Aviso tono="info">{aviso}</Aviso>}
        <Boton type="submit" tam="g" variante="blanco" className="boton-ancho" cargando={enviando}>
          Entrar
        </Boton>
        <Boton variante="plano" onClick={recuperar}>
          Olvidé mi clave
        </Boton>
        {pie}
      </form>
    </main>
  );
}
