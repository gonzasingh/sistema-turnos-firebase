import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { linkPublico as linkDe } from '../ejemplo.js';
import { useCopiar } from '../hooks.js';
import { destinoDe } from '../Ingresar.jsx';
import Barra from '../marca/Barra.jsx';
import { useMarca } from '../marca/tema.js';
import { variablesDeTema } from '../tema.js';
import { Aviso, Boton, BotonIcono, Campo, Girador, Hoja, Logo, Segmentado, Selector, Vacio, haceCuanto, useAvisos } from '../ui/index.jsx';
import { Encabezado } from '../panel/comun.jsx';
import { linkWhatsApp, telefonoLegible } from '../../../compartido/telefono.js';
import { RUBROS } from '../../../compartido/vocabulario.js';
import { CLAVE_MINIMA, ID_VALIDO, IDS_RESERVADOS, USUARIO_ADMIN, USUARIO_VALIDO, idDesde } from '../../../compartido/negocio.js';
import { DIAS_PRUEBA, PLANES, planDe, precioTexto } from '../../../compartido/planes.js';

function InsigniaPlan({ negocio }) {
  const plan = planDe(negocio);
  if (!plan.prueba) return <span className={`insignia ${plan.id === 'pro' ? 'insignia-pro' : 'insignia-espera'} con-margen`}>{plan.nombre}</span>;
  if (plan.vencida) return <span className="insignia insignia-error con-margen">Prueba vencida</span>;
  return <span className="insignia insignia-neutro con-margen">{plan.dias === null ? 'Prueba' : `Prueba · ${plan.dias === 1 ? 'queda 1 día' : `quedan ${plan.dias} días`}`}</span>;
}

function CambiarPlan({ negocio, alCerrar }) {
  const avisar = useAvisos();
  const [plan, setPlan] = useState('pro');
  const [guardando, setGuardando] = useState(false);
  const actual = negocio ? planDe(negocio) : null;

  useEffect(() => {
    if (negocio) setPlan(actual.prueba ? 'pro' : actual.id);
  }, [negocio]);

  const guardar = async () => {
    setGuardando(true);
    try {
      await datos.cambiarPlan(negocio.id, plan);
      avisar(`${negocio.nombre} pasó al plan ${PLANES[plan].nombre}`, { icono: 'check_circle' });
      alCerrar();
    } catch (e) {
      avisar(mensajeDeError(e), { tono: 'error' });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Hoja
      abierta={Boolean(negocio)}
      alCerrar={alCerrar}
      titulo="Plan"
      subtitulo={negocio?.nombre}
      acciones={
        <Boton cargando={guardando} disabled={!actual?.prueba && actual?.id === plan} onClick={guardar}>
          Guardar
        </Boton>
      }
    >
      {actual && (
        <div className="formulario">
          <p className="t-cuerpo">
            Ahora: <InsigniaPlan negocio={negocio} />
          </p>
          <Segmentado
            etiqueta="Plan"
            opciones={Object.entries(PLANES).map(([valor, p]) => ({ valor, texto: `${p.nombre} · ${precioTexto(p.precio)}` }))}
            valor={plan}
            alCambiar={setPlan}
          />
          <p className="t-chico apagado">
            {plan === 'basico'
              ? `Hasta ${PLANES.basico.equipo} personas. Sin recordatorios automáticos, chat, asistente, comisiones ni reportes. Lo que ya cargó no se borra.`
              : 'Todo: equipo sin límite, recordatorios automáticos, reserva en el chat, asistente con Gemini, comisiones y reportes.'}
          </p>
        </div>
      )}
    </Hoja>
  );
}

function claveNueva() {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint32Array(10)), (n) => letras[n % letras.length]).join('');
}

function revisarAcceso(usuario, clave) {
  if (!USUARIO_VALIDO.test(usuario) || usuario === USUARIO_ADMIN) return 'El usuario lleva de 3 a 30 letras, números, puntos o guiones';
  if (clave.length < CLAVE_MINIMA) return `La clave tiene que tener al menos ${CLAVE_MINIMA} caracteres`;
  return null;
}

// Lo que hay que mandarle al cliente. La clave solo se puede ver en este momento.
function DatosDeAcceso({ entrega }) {
  const copiar = useCopiar();
  const texto = `Turnero de ${entrega.nombre}\nLink para tus clientes: ${linkDe(entrega.id)}\nTu panel: ${linkDe(entrega.id)}/panel\nUsuario: ${entrega.usuario}\nClave: ${entrega.clave}\nTambién podés entrar desde ${location.origin}/ingresar`;
  return (
    <div className="formulario">
      <Aviso tono="ok">Listo. Copiá estos datos ahora: la clave no se vuelve a mostrar.</Aviso>
      <pre className="dato-acceso t-cuerpo">{texto}</pre>
      <Boton icono="content_copy" onClick={() => copiar(texto, 'Acceso copiado')}>
        Copiar para mandar
      </Boton>
    </div>
  );
}

function NuevoTurnero({ abierta, pedido, alCerrar, alCrear }) {
  const inicial = () => {
    const id = pedido ? idDesde(pedido.negocio) : '';
    return { nombre: pedido?.negocio ?? '', id, rubro: pedido?.rubro ?? 'general', plan: 'prueba', usuario: id.slice(0, 30), clave: claveNueva(), idTocado: false, usuarioTocado: false };
  };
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
      await datos.crearNegocio({ negocioId: form.id, nombre: form.nombre.trim(), rubro: form.rubro, plan: form.plan, usuario, clave: form.clave });
      setEntrega({ id: form.id, nombre: form.nombre.trim(), usuario, clave: form.clave });
      alCrear();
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
      subtitulo={pedido && `Para ${pedido.nombre}`}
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
            {Object.entries(RUBROS).map(([valor, r]) => (
              <option key={valor} value={valor}>
                {r.titulo}
              </option>
            ))}
          </Selector>
          <Selector etiqueta="Plan" value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })} ayuda={pedido?.plan ? `En el pedido eligió el ${PLANES[pedido.plan].nombre}` : null}>
            <option value="prueba">Prueba de {DIAS_PRUEBA} días, con todo lo del Pro</option>
            {Object.entries(PLANES).map(([valor, p]) => (
              <option key={valor} value={valor}>
                {p.nombre}, {precioTexto(p.precio)} por mes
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

function Pedidos({ alCrear }) {
  const avisar = useAvisos();
  const [pedidos, setPedidos] = useState([]);
  useEffect(() => datos.escucharPedidos(setPedidos, () => setPedidos([])), []);
  if (!pedidos.length) return null;

  const borrar = async (p) => {
    try {
      await datos.borrarPedido(p.id);
      avisar(`Borraste el pedido de ${p.negocio}`);
    } catch (e) {
      avisar(mensajeDeError(e), { tono: 'error' });
    }
  };

  return (
    <section className="pedidos" aria-labelledby="pedidos">
      <h2 id="pedidos" className="t-titulo-g">
        {pedidos.length === 1 ? 'Un pedido sin responder' : `${pedidos.length} pedidos sin responder`}
      </h2>
      <ul className="lista-grupo">
        {pedidos.map((p) => (
          <li key={p.id} className="pedido">
            <div className="pedido-texto">
              <p className="t-titulo">
                {p.negocio} <span className="t-chico apagado">{RUBROS[p.rubro]?.titulo}</span>
                {PLANES[p.plan] && <span className="insignia insignia-neutro con-margen">Quiere el {PLANES[p.plan].nombre}</span>}
              </p>
              <p className="t-chico apagado">
                {p.nombre} · {telefonoLegible(p.telefono)} · {haceCuanto(p.creado)}
              </p>
              {p.mensaje && <p className="t-cuerpo">{p.mensaje}</p>}
            </div>
            <div className="turnero-acciones">
              <Boton variante="tonal" tam="c" icono="add_business" onClick={() => alCrear(p)}>
                Crear turnero
              </Boton>
              <Boton
                como="a"
                variante="borde"
                tam="c"
                icono="chat"
                href={linkWhatsApp(p.telefono, `Hola ${p.nombre.split(' ')[0]}, te escribo de Sa-Turno por el turnero de ${p.negocio}.`)}
                target="_blank"
                rel="noreferrer"
              >
                Escribirle
              </Boton>
              <BotonIcono icono="delete" etiqueta={`Borrar el pedido de ${p.negocio}`} onClick={() => borrar(p)} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Turneros({ usuario, modo, alternar }) {
  const avisar = useAvisos();
  const copiar = useCopiar();
  const [negocios, setNegocios] = useState(null);
  const [accesos, setAccesos] = useState([]);
  const [error, setError] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [nuevo, setNuevo] = useState(false);
  const [pedido, setPedido] = useState(null);
  const [acceso, setAcceso] = useState(null);
  const [aBorrar, setABorrar] = useState(null);
  const [planDeQuien, setPlanDeQuien] = useState(null);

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
      <Barra como={Link} to="/" modo={modo} alCambiarModo={alternar} />
      <Encabezado conModo={false} titulo="Mis turneros" detalle={`Entraste como ${usuario.usuario ?? usuario.email}`}>
        <Boton variante="plano" icono="logout" onClick={datos.salir}>
          Salir
        </Boton>
        <Boton icono="add_business" onClick={() => (setPedido(null), setNuevo(true))}>
          Nuevo turnero
        </Boton>
      </Encabezado>

      <Pedidos alCrear={(p) => (setPedido(p), setNuevo(true))} />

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
                    <InsigniaPlan negocio={n} />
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
                <Boton variante="borde" tam="c" icono="content_copy" onClick={() => copiar(linkDe(n.id), 'Link copiado')}>
                  Copiar link
                </Boton>
                <Boton variante="borde" tam="c" icono="key" onClick={() => setAcceso(n)}>
                  Acceso
                </Boton>
                <Boton variante="borde" tam="c" icono="workspace_premium" onClick={() => setPlanDeQuien(n)}>
                  Plan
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

      <NuevoTurnero abierta={nuevo} pedido={pedido} alCerrar={() => setNuevo(false)} alCrear={() => pedido && datos.borrarPedido(pedido.id).catch(() => {})} />
      <CambiarAcceso negocio={acceso} actual={acceso && duenio(acceso.id)?.usuario} alCerrar={() => setAcceso(null)} />
      <Eliminar negocio={aBorrar} alCerrar={() => setABorrar(null)} />
      <CambiarPlan negocio={planDeQuien} alCerrar={() => setPlanDeQuien(null)} />
    </div>
  );
}

export default function Admin() {
  const [usuario, setUsuario] = useState(undefined);
  useEffect(() => datos.sesion(setUsuario), []);
  const [modo, alternar] = useMarca('Turneros de Sa-Turno');

  if (usuario === undefined) {
    return (
      <div className="pantalla-centro">
        <Girador tam={48} />
      </div>
    );
  }
  if (usuario?.rol !== 'admin') return <Navigate to={destinoDe(usuario) ?? '/ingresar'} replace />;
  return <Turneros usuario={usuario} modo={modo} alternar={alternar} />;
}
