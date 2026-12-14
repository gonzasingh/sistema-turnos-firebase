// Página principal: solo para el administrador. Desde acá se ven y manejan todos los turneros.
import { useEffect, useLayoutEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import Login from '../Login.jsx';
import { aplicarIcono, aplicarTema, variablesDeTema } from '../tema.js';
import { Aviso, Boton, Campo, Girador, Hoja, Icono, Logo, Selector, Vacio, useAvisos } from '../ui/index.jsx';
import { Encabezado } from '../panel/comun.jsx';
import { CLAVE_MINIMA, ID_VALIDO, IDS_RESERVADOS, USUARIO_ADMIN, USUARIO_VALIDO, idDesde } from '../../../compartido/negocio.js';

const RUBROS = {
  general: 'Otro rubro',
  barberia: 'Barbería',
  peluqueria: 'Peluquería',
  estetica: 'Estética',
  odontologia: 'Odontología',
  consultorio: 'Consultorio',
  veterinaria: 'Veterinaria',
  taller: 'Taller mecánico'
};

const linkDe = (id) => (import.meta.env.VITE_DEMO ? `${location.origin}${location.pathname}#/${id}` : `${location.origin}/${id}`);

function claveNueva() {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint32Array(10)), (n) => letras[n % letras.length]).join('');
}

function revisarAcceso(usuario, clave) {
  if (!USUARIO_VALIDO.test(usuario) || usuario === USUARIO_ADMIN) return 'El usuario lleva de 3 a 30 letras, números, puntos o guiones';
  if (clave.length < CLAVE_MINIMA) return `La clave tiene que tener al menos ${CLAVE_MINIMA} caracteres`;
  return null;
}

function useCopiar() {
  const avisar = useAvisos();
  return async (texto, que) => {
    try {
      await navigator.clipboard.writeText(texto);
      avisar(`${que} copiado`, { icono: 'content_copy' });
    } catch {
      avisar('No se pudo copiar. Seleccionalo a mano.', { tono: 'error' });
    }
  };
}

// Lo que hay que mandarle al cliente. La clave solo se puede ver en este momento.
function DatosDeAcceso({ entrega }) {
  const copiar = useCopiar();
  const texto = `Turnero de ${entrega.nombre}\nLink para tus clientes: ${linkDe(entrega.id)}\nTu panel: ${linkDe(entrega.id)}/panel\nUsuario: ${entrega.usuario}\nClave: ${entrega.clave}`;
  return (
    <div className="formulario">
      <Aviso tono="ok">Listo. Copiá estos datos ahora: la clave no se vuelve a mostrar.</Aviso>
      <pre className="dato-acceso t-cuerpo">{texto}</pre>
      <Boton icono="content_copy" onClick={() => copiar(texto, 'Acceso')}>
        Copiar para mandar
      </Boton>
    </div>
  );
}

function NuevoTurnero({ abierta, alCerrar }) {
  const inicial = () => ({ nombre: '', id: '', rubro: 'general', usuario: '', clave: claveNueva(), idTocado: false, usuarioTocado: false });
  const [form, setForm] = useState(inicial);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [entrega, setEntrega] = useState(null);

  useEffect(() => {
    if (!abierta) return;
    setForm(inicial());
    setError(null);
    setEntrega(null);
  }, [abierta]);

  const cambiarNombre = (nombre) =>
    setForm((f) => {
      const id = f.idTocado ? f.id : idDesde(nombre);
      return { ...f, nombre, id, usuario: f.usuarioTocado ? f.usuario : id.slice(0, 30) };
    });

  const crear = async () => {
    const usuario = form.usuario.trim().toLowerCase();
    if (!form.nombre.trim()) return setError('Escribí el nombre del negocio');
    if (!ID_VALIDO.test(form.id) || IDS_RESERVADOS.includes(form.id)) return setError('El link lleva de 3 a 40 letras, números y guiones');
    const problema = revisarAcceso(usuario, form.clave);
    if (problema) return setError(problema);
    setError(null);
    setGuardando(true);
    try {
      await datos.crearNegocio({ negocioId: form.id, nombre: form.nombre.trim(), rubro: form.rubro, usuario, clave: form.clave });
      setEntrega({ id: form.id, nombre: form.nombre.trim(), usuario, clave: form.clave });
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Hoja
      abierta={abierta}
      alCerrar={alCerrar}
      titulo="Nuevo turnero"
      acciones={
        entrega ? (
          <Boton variante="tonal" onClick={alCerrar}>
            Cerrar
          </Boton>
        ) : (
          <Boton cargando={guardando} onClick={crear}>
            Crear turnero
          </Boton>
        )
      }
    >
      {entrega ? (
        <DatosDeAcceso entrega={entrega} />
      ) : (
        <div className="formulario">
          <Campo etiqueta="Nombre del negocio" value={form.nombre} onChange={(e) => cambiarNombre(e.target.value)} maxLength={80} />
          <Campo
            etiqueta="Link del turnero"
            icono="link"
            autoCapitalize="none"
            spellCheck={false}
            ayuda={form.id ? linkDe(form.id) : 'Se arma solo con el nombre'}
            value={form.id}
            onChange={(e) => setForm({ ...form, id: e.target.value.toLowerCase(), idTocado: true })}
            maxLength={40}
          />
          <Selector etiqueta="Rubro" value={form.rubro} onChange={(e) => setForm({ ...form, rubro: e.target.value })}>
            {Object.entries(RUBROS).map(([valor, texto]) => (
              <option key={valor} value={valor}>
                {texto}
              </option>
            ))}
          </Selector>
          <Campo
            etiqueta="Usuario del dueño"
            icono="person"
            autoCapitalize="none"
            spellCheck={false}
            autoComplete="off"
            value={form.usuario}
            onChange={(e) => setForm({ ...form, usuario: e.target.value, usuarioTocado: true })}
            maxLength={30}
          />
          <Campo etiqueta="Clave del dueño" icono="key" autoComplete="off" spellCheck={false} value={form.clave} onChange={(e) => setForm({ ...form, clave: e.target.value })} maxLength={100} />
          {error && <Aviso tono="error">{error}</Aviso>}
        </div>
      )}
    </Hoja>
  );
}

function CambiarAcceso({ negocio, actual, alCerrar }) {
  const [form, setForm] = useState({ usuario: '', clave: '' });
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [entrega, setEntrega] = useState(null);

  useEffect(() => {
    if (!negocio) return;
    setForm({ usuario: actual ?? negocio.id.slice(0, 30), clave: claveNueva() });
    setError(null);
    setEntrega(null);
  }, [negocio?.id]);

  const guardar = async () => {
    const usuario = form.usuario.trim().toLowerCase();
    const problema = revisarAcceso(usuario, form.clave);
    if (problema) return setError(problema);
    setError(null);
    setGuardando(true);
    try {
      await datos.definirAcceso({ negocioId: negocio.id, usuario, clave: form.clave });
      setEntrega({ id: negocio.id, nombre: negocio.nombre, usuario, clave: form.clave });
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Hoja
      abierta={Boolean(negocio)}
      alCerrar={alCerrar}
      titulo="Acceso del dueño"
      subtitulo={negocio?.nombre}
      acciones={
        entrega ? (
          <Boton variante="tonal" onClick={alCerrar}>
            Cerrar
          </Boton>
        ) : (
          <Boton cargando={guardando} onClick={guardar}>
            Guardar acceso
          </Boton>
        )
      }
    >
      {entrega ? (
        <DatosDeAcceso entrega={entrega} />
      ) : (
        <div className="formulario">
          <p className="t-cuerpo apagado">La clave anterior deja de servir.</p>
          <Campo etiqueta="Usuario" icono="person" autoCapitalize="none" spellCheck={false} autoComplete="off" value={form.usuario} onChange={(e) => setForm({ ...form, usuario: e.target.value })} maxLength={30} />
          <Campo etiqueta="Clave nueva" icono="key" autoComplete="off" spellCheck={false} value={form.clave} onChange={(e) => setForm({ ...form, clave: e.target.value })} maxLength={100} />
          {error && <Aviso tono="error">{error}</Aviso>}
        </div>
      )}
    </Hoja>
  );
}

function Eliminar({ negocio, alCerrar }) {
  const avisar = useAvisos();
  const [confirmacion, setConfirmacion] = useState('');
  const [error, setError] = useState(null);
  const [borrando, setBorrando] = useState(false);

  useEffect(() => {
    setConfirmacion('');
    setError(null);
  }, [negocio?.id]);

  const borrar = async () => {
    setBorrando(true);
    try {
      await datos.eliminarNegocio({ negocioId: negocio.id, confirmacion });
      avisar(`Eliminaste ${negocio.nombre}`);
      alCerrar();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setBorrando(false);
    }
  };

  return (
    <Hoja
      abierta={Boolean(negocio)}
      alCerrar={alCerrar}
      titulo="Eliminar turnero"
      subtitulo={negocio?.nombre}
      acciones={
        <Boton variante="peligro" cargando={borrando} disabled={confirmacion !== negocio?.id} onClick={borrar}>
          Eliminar para siempre
        </Boton>
      }
    >
      <div className="formulario">
        <Aviso tono="alerta">Se borran sus turnos, clientes, mensajes y accesos. No se puede deshacer. Si solo dejó de pagar, mejor pausalo.</Aviso>
        <Campo etiqueta={`Para confirmar escribí ${negocio?.id ?? ''}`} autoCapitalize="none" spellCheck={false} autoComplete="off" value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} />
        {error && <Aviso tono="error">{error}</Aviso>}
      </div>
    </Hoja>
  );
}

function Turneros({ usuario }) {
  const avisar = useAvisos();
  const copiar = useCopiar();
  const [negocios, setNegocios] = useState(null);
  const [accesos, setAccesos] = useState([]);
  const [error, setError] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [nuevo, setNuevo] = useState(false);
  const [acceso, setAcceso] = useState(null);
  const [aBorrar, setABorrar] = useState(null);

  useEffect(() => datos.escucharNegocios(setNegocios, (e) => setError(mensajeDeError(e))), []);
  useEffect(() => datos.escucharAccesos(setAccesos, () => setAccesos([])), []);

  const duenio = (id) => accesos.find((a) => a.negocioId === id);
  const filtro = busqueda.trim().toLowerCase();
  const lista = (negocios ?? []).filter((n) => !filtro || `${n.nombre} ${n.id}`.toLowerCase().includes(filtro));

  const pausar = async (n) => {
    const activo = n.activo === false;
    try {
      await datos.pausarNegocio(n.id, activo);
      avisar(activo ? `${n.nombre} vuelve a tomar reservas` : `${n.nombre} quedó pausado`);
    } catch (e) {
      avisar(mensajeDeError(e), { tono: 'error' });
    }
  };

  return (
    <div className="pagina admin">
      <Encabezado titulo="Mis turneros" detalle={`Entraste como ${usuario.usuario ?? usuario.email}`}>
        <Boton variante="plano" icono="logout" onClick={datos.salir}>
          Salir
        </Boton>
        <Boton icono="add_business" onClick={() => setNuevo(true)}>
          Nuevo turnero
        </Boton>
      </Encabezado>

      {error && <Aviso tono="error">{error}</Aviso>}
      {negocios && negocios.length > 4 && <Campo etiqueta="Buscar por nombre o link" icono="search" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />}

      {!negocios ? (
        !error && (
          <div className="pantalla-centro chica">
            <Girador tam={48} />
          </div>
        )
      ) : lista.length === 0 ? (
        <Vacio icono="storefront" titulo={filtro ? 'Ningún turnero coincide' : 'Todavía no hay turneros'} />
      ) : (
        <ul className="lista-grupo">
          {lista.map((n) => (
            <li key={n.id} className="turnero">
              <div className="turnero-cabeza">
                {/* Los colores del negocio son solo para su logo: el resto sigue el tema de esta página. */}
                <span className="turnero-logo" style={variablesDeTema(n.colores).vars}>
                  <Logo negocio={n} />
                </span>
                <div>
                  <p className="t-titulo-g">
                    {n.nombre}
                    {n.activo === false && <span className="insignia insignia-neutro con-margen">Pausado</span>}
                  </p>
                  <p className="t-chico apagado turnero-link">
                    /{n.id} · {duenio(n.id) ? `usuario ${duenio(n.id).usuario ?? duenio(n.id).email}` : 'sin acceso de dueño'}
                  </p>
                </div>
              </div>
              <div className="turnero-acciones">
                <Boton como={Link} to={`/${n.id}/panel`} variante="tonal" tam="c" icono="settings">
                  Panel
                </Boton>
                <Boton como="a" href={linkDe(n.id)} target="_blank" rel="noreferrer" variante="borde" tam="c" icono="open_in_new">
                  Ver
                </Boton>
                <Boton variante="borde" tam="c" icono="content_copy" onClick={() => copiar(linkDe(n.id), 'Link')}>
                  Copiar link
                </Boton>
                <Boton variante="borde" tam="c" icono="key" onClick={() => setAcceso(n)}>
                  Acceso
                </Boton>
                <Boton variante="plano" tam="c" icono={n.activo === false ? 'play_arrow' : 'pause'} onClick={() => pausar(n)}>
                  {n.activo === false ? 'Reactivar' : 'Pausar'}
                </Boton>
                <Boton variante="plano" tam="c" icono="delete" onClick={() => setABorrar(n)}>
                  Eliminar
                </Boton>
              </div>
            </li>
          ))}
        </ul>
      )}

      <NuevoTurnero abierta={nuevo} alCerrar={() => setNuevo(false)} />
      <CambiarAcceso negocio={acceso} actual={acceso && duenio(acceso.id)?.usuario} alCerrar={() => setAcceso(null)} />
      <Eliminar negocio={aBorrar} alCerrar={() => setABorrar(null)} />
    </div>
  );
}

export default function Admin() {
  const [usuario, setUsuario] = useState(undefined);
  useEffect(() => datos.sesion(setUsuario), []);
  useLayoutEffect(() => {
    aplicarTema({ marca: '#4F5B93', tema: 'claro' });
    aplicarIcono(null);
    document.title = 'Turnos';
  }, []);

  if (usuario === undefined) {
    return (
      <div className="pantalla-centro">
        <Girador tam={48} />
      </div>
    );
  }
  if (!usuario) {
    return (
      <Login
        titulo="Turnos"
        detalle="Acceso del administrador"
        marca={
          <span className="icono-redondo">
            <Icono n="lock" tam={24} />
          </span>
        }
      />
    );
  }
  if (usuario.rol !== 'admin') {
    return (
      <main className="pantalla-centro">
        <Vacio icono="lock" titulo="Esta página es solo del administrador" accion={<Boton variante="tonal" onClick={datos.salir}>Salir</Boton>}>
          Para tu negocio usá el link de tu turnero.
        </Vacio>
      </main>
    );
  }
  return <Turneros usuario={usuario} />;
}
