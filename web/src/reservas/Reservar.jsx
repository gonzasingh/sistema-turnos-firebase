import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { guardar, leerGuardado, useCatalogo } from '../hooks.js';
import { Avatar, Aviso, Boton, Campo, Girador, Icono, Interruptor, Vacio } from '../ui/index.jsx';
import SelectorHorario from './SelectorHorario.jsx';
import Cabecera from './Cabecera.jsx';
import TarjetaTurno from './TarjetaTurno.jsx';
import { linkGoogle, descargarIcs } from './calendario.js';
import { personasPara } from '../../../compartido/agenda.js';
import { aHora, duracionTexto, fechaCorta } from '../../../compartido/fechas.js';
import { normalizarTelefono, telefonoLegible } from '../../../compartido/telefono.js';

const precio = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });

function Paso({ abierto, hecho, bloqueado, titulo, resumen, alEditar, children }) {
  const ref = useRef(null);
  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      return;
    }
    if (abierto && window.matchMedia('(max-width: 899px)').matches) {
      setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    }
  }, [abierto]);
  return (
    <section ref={ref} className={`paso ${abierto ? 'abierto' : ''} ${hecho ? 'hecho' : ''} ${bloqueado ? 'bloqueado' : ''}`}>
      <header className="paso-cabecera">
        <span className="paso-marca" aria-hidden="true">
          {hecho && !abierto ? <Icono n="check" tam={18} /> : <span className="paso-punto" />}
        </span>
        <div className="paso-titulos">
          <h2 className="t-titulo-g">{titulo}</h2>
          {!abierto && hecho && resumen && <p className="paso-resumen">{resumen}</p>}
        </div>
        {!abierto && hecho && (
          <Boton variante="plano" tam="c" onClick={alEditar}>
            Cambiar
          </Boton>
        )}
      </header>
      {abierto && <div className="paso-cuerpo">{children}</div>}
    </section>
  );
}

export default function Reservar() {
  const negocio = useOutletContext();
  const voc = negocio.voc;
  const { catalogo, error: errorCatalogo } = useCatalogo(negocio.id);
  const [params] = useSearchParams();
  const recordado = useMemo(() => leerGuardado(`turnos:cliente:${negocio.id}`, null), [negocio.id]);

  const [paso, setPaso] = useState('servicio');
  const [servicioId, setServicioId] = useState(null);
  const [personaId, setPersonaId] = useState(null);
  const [cuando, setCuando] = useState(null);
  const [perdido, setPerdido] = useState(false);
  const [cliente, setCliente] = useState(() => ({
    nombre: params.get('nombre') ?? recordado?.nombre ?? '',
    telefono: params.get('tel') ? telefonoLegible(params.get('tel')) : recordado?.telefono ?? '',
    extra: recordado?.extra ?? ''
  }));
  const [recordar, setRecordar] = useState(recordado != null);
  const [errores, setErrores] = useState({});
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState(null);
  const [resultado, setResultado] = useState(null);

  const servicios = catalogo?.servicios.filter((s) => s.activo !== false) ?? [];
  const servicio = servicios.find((s) => s.id === servicioId) ?? null;
  const personas = servicio && catalogo ? personasPara(servicio, catalogo.equipo) : [];
  const unaSola = personas.length === 1;
  const persona = personaId === 'cualquiera' ? null : personas.find((p) => p.id === personaId) ?? null;

  const elegirServicio = (id) => {
    setServicioId(id);
    setCuando(null);
    const s = servicios.find((x) => x.id === id);
    const ps = personasPara(s, catalogo.equipo);
    if (ps.length === 1) {
      setPersonaId(ps[0].id);
      setPaso('cuando');
    } else {
      if (personaId && personaId !== 'cualquiera' && !ps.some((p) => p.id === personaId)) setPersonaId(null);
      setPaso(personaId && (personaId === 'cualquiera' || ps.some((p) => p.id === personaId)) ? 'cuando' : 'persona');
    }
  };

  const elegirPersona = (id) => {
    setPersonaId(id);
    setCuando(null);
    setPaso('cuando');
  };

  const elegirCuando = useCallback((v) => {
    setCuando(v);
    if (v.perdido) setPerdido(true);
    if (v.hora != null) {
      setPerdido(false);
      setPaso('datos');
    }
  }, []);

  const validar = () => {
    const e = {};
    if (!cliente.nombre.trim()) e.nombre = 'Escribí tu nombre';
    if (!normalizarTelefono(cliente.telefono, negocio.pais ?? '54')) e.telefono = 'Revisá el número. Ejemplo: 11 2345 6789';
    if (negocio.campoExtra?.obligatorio && !cliente.extra.trim()) e.extra = `Completá ${negocio.campoExtra.etiqueta.toLowerCase()}`;
    setErrores(e);
    return !Object.keys(e).length;
  };

  const reservar = async (ev) => {
    ev?.preventDefault();
    setErrorEnvio(null);
    if (!validar()) return;
    setEnviando(true);
    try {
      const r = await datos.reservar({
        negocioId: negocio.id,
        servicioId,
        personaId: personaId ?? 'cualquiera',
        fecha: cuando.fecha,
        hora: cuando.hora,
        cliente: { nombre: cliente.nombre.trim(), telefono: cliente.telefono, extra: cliente.extra.trim() }
      });
      guardar(`turnos:cliente:${negocio.id}`, recordar ? { nombre: cliente.nombre.trim(), telefono: cliente.telefono, extra: cliente.extra.trim() } : null);
      setResultado(r);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      if (e.code === 'functions/already-exists') {
        setCuando((c) => ({ fecha: c.fecha, hora: null }));
        setPerdido(true);
        setPaso('cuando');
      } else {
        setErrorEnvio(mensajeDeError(e));
      }
    } finally {
      setEnviando(false);
    }
  };

  const reiniciar = () => {
    setResultado(null);
    setServicioId(null);
    setCuando(null);
    setPaso('servicio');
  };

  if (errorCatalogo) {
    return (
      <div className="reserva">
        <Cabecera negocio={negocio} />
        <main className="pantalla-centro">
          <Vacio icono="error" titulo="No pudimos cargar los turnos">
            {errorCatalogo}
          </Vacio>
        </main>
      </div>
    );
  }

  if (resultado) {
    return (
      <div className="reserva">
        <Cabecera negocio={negocio} />
        <main className="confirmado">
          <div className="confirmado-sello" aria-hidden="true">
            <svg viewBox="0 0 48 48" className="confirmado-forma">
              <path d="M24 2.5c3 0 4.6 2.9 7.2 3.8 2.7 1 5.9-.1 8 2s1 5.3 2 8c.9 2.6 3.8 4.2 3.8 7.2s-2.9 4.6-3.8 7.2c-1 2.7.1 5.9-2 8s-5.3 1-8 2c-2.6.9-4.2 3.8-7.2 3.8s-4.6-2.9-7.2-3.8c-2.7-1-5.9.1-8-2s-1-5.3-2-8c-.9-2.6-3.8-4.2-3.8-7.2s2.9-4.6 3.8-7.2c1-2.7-.1-5.9 2-8s5.3-1 8-2c2.6-.9 4.2-3.8 7.2-3.8z" />
            </svg>
            <Icono n="check" tam={52} />
          </div>
          <h1 className="t-titular">¡Listo, {resultado.cliente.nombre.split(' ')[0]}! Tu turno está confirmado</h1>
          <p className="t-cuerpo apagado confirmado-bajada">
            {negocio.whatsapp?.via
              ? `Te mandamos los datos por WhatsApp al ${telefonoLegible(normalizarTelefono(cliente.telefono))} y te recordamos antes del turno.`
              : 'Guardá este link para cambiarlo o cancelarlo.'}
          </p>
          <TarjetaTurno negocio={negocio} turno={resultado} />
          <div className="confirmado-acciones">
            <Boton como="a" variante="tonal" icono="calendar_add_on" href={linkGoogle(negocio, resultado, resultado.link)} target="_blank" rel="noreferrer">
              Google Calendar
            </Boton>
            <Boton variante="tonal" icono="calendar_month" onClick={() => descargarIcs(negocio, resultado, resultado.link)}>
              Otro calendario
            </Boton>
            <Boton como={Link} variante="borde" icono="edit" to={`/${negocio.id}/turno/${resultado.id}?t=${resultado.token}`}>
              Cambiar o cancelar
            </Boton>
          </div>
          <Boton variante="plano" icono="add" onClick={reiniciar}>
            Sacar otro turno
          </Boton>
        </main>
      </div>
    );
  }

  const resumenCuando = cuando?.hora != null ? `${fechaCorta(cuando.fecha)} · ${aHora(cuando.hora)}` : null;
  const listo = servicio && cuando?.hora != null;

  return (
    <div className="reserva">
      <Cabecera negocio={negocio} />
      <main className="reserva-contenido">
        <div className="reserva-intro">
          <h1 className="t-display">Sacá tu turno</h1>
          <p className="t-cuerpo apagado">
            Elegí qué necesitás y el horario.{negocio.whatsapp?.via ? ' La confirmación te llega por WhatsApp.' : ''}
          </p>
        </div>

        {!catalogo ? (
          <div className="pantalla-centro chica">
            <Girador tam={48} />
          </div>
        ) : (
          <div className="reserva-grilla">
            <div className="pasos">
              <Paso
                abierto={paso === 'servicio'}
                hecho={Boolean(servicio)}
                titulo="¿Qué necesitás?"
                resumen={servicio && [servicio.nombre, servicio.mostrarDuracion !== false && duracionTexto(servicio.duracion)].filter(Boolean).join(' · ')}
                alEditar={() => setPaso('servicio')}
              >
                {servicios.length === 0 ? (
                  <Vacio icono="storefront" titulo="Todavía no hay servicios cargados" />
                ) : (
                  <ul className="lista-grupo opciones" role="radiogroup" aria-label={voc.servicios}>
                    {servicios.map((s) => (
                      <li key={s.id}>
                        <button type="button" role="radio" aria-checked={s.id === servicioId} className="opcion" onClick={() => elegirServicio(s.id)}>
                          <span className="fila-texto">
                            <span className="t-titulo">{s.nombre}</span>
                            <span className="t-chico apagado">
                              {[s.mostrarDuracion !== false && `${duracionTexto(s.duracion)} aprox.`, s.precio && precio.format(s.precio)].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                          <span className="opcion-radio" aria-hidden="true">
                            <Icono n="check" tam={18} />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Paso>

              {!unaSola && (
                <Paso
                  abierto={paso === 'persona'}
                  hecho={Boolean(personaId)}
                  bloqueado={!servicio}
                  titulo={`¿Con quién?`}
                  resumen={personaId === 'cualquiera' ? `${voc.cualquiera}` : persona?.nombre}
                  alEditar={() => setPaso('persona')}
                >
                  <div className="personas" role="radiogroup" aria-label={voc.personas}>
                    <button type="button" role="radio" aria-checked={personaId === 'cualquiera'} className="persona" onClick={() => elegirPersona('cualquiera')}>
                      <span className="persona-cualquiera">
                        <Icono n="group" tam={24} />
                      </span>
                      <span className="t-titulo">{voc.cualquiera}</span>
                      <span className="t-chico apagado">{voc.cualquieraDetalle}</span>
                    </button>
                    {personas.map((p) => (
                      <button key={p.id} type="button" role="radio" aria-checked={personaId === p.id} className="persona" onClick={() => elegirPersona(p.id)}>
                        <Avatar nombre={p.nombre} foto={p.foto} tam={48} />
                        <span className="t-titulo">{p.nombre}</span>
                        <span className="t-chico apagado">{voc.persona}</span>
                      </button>
                    ))}
                  </div>
                </Paso>
              )}

              <Paso
                abierto={paso === 'cuando'}
                hecho={cuando?.hora != null}
                bloqueado={!servicio || (!unaSola && !personaId)}
                titulo="¿Cuándo?"
                resumen={resumenCuando}
                alEditar={() => setPaso('cuando')}
              >
                {perdido && (
                  <Aviso tono="alerta" icono="event_busy">
                    Alguien reservó ese horario recién. Elegí otro.
                  </Aviso>
                )}
                {servicio && (
                  <SelectorHorario
                    negocio={negocio}
                    catalogo={catalogo}
                    servicio={servicio}
                    personaId={personaId ?? 'cualquiera'}
                    valor={cuando}
                    alElegir={elegirCuando}
                  />
                )}
              </Paso>

              <Paso abierto={paso === 'datos'} hecho={false} bloqueado={!listo} titulo="Tus datos">
                <form className="formulario" onSubmit={reservar} noValidate>
                  <Campo
                    etiqueta="Nombre y apellido"
                    autoComplete="name"
                    value={cliente.nombre}
                    error={errores.nombre}
                    onChange={(e) => setCliente({ ...cliente, nombre: e.target.value })}
                    maxLength={80}
                  />
                  <Campo
                    etiqueta="WhatsApp"
                    icono="call"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={cliente.telefono}
                    error={errores.telefono}
                    ayuda={!errores.telefono ? 'Con código de área, sin 0 ni 15' : null}
                    onChange={(e) => setCliente({ ...cliente, telefono: e.target.value })}
                  />
                  {negocio.campoExtra && (
                    <Campo
                      etiqueta={`${negocio.campoExtra.etiqueta}${negocio.campoExtra.obligatorio ? '' : ' (opcional)'}`}
                      value={cliente.extra}
                      error={errores.extra}
                      ayuda={!errores.extra ? `Ej: ${negocio.campoExtra.ejemplo}` : null}
                      onChange={(e) => setCliente({ ...cliente, extra: e.target.value })}
                      maxLength={120}
                    />
                  )}
                  <Interruptor marcado={recordar} alCambiar={setRecordar} detalle="Así la próxima no los escribís de nuevo">
                    Recordar mis datos en este dispositivo
                  </Interruptor>
                  {errorEnvio && <Aviso tono="error">{errorEnvio}</Aviso>}
                  <Boton type="submit" tam="g" className="boton-ancho" cargando={enviando} icono="event_available">
                    {enviando ? 'Reservando…' : resumenCuando ? `Reservar · ${resumenCuando}` : 'Reservar'}
                  </Boton>
                </form>
              </Paso>
            </div>

            <aside className="resumen" aria-label="Resumen">
              <p className="t-etiqueta apagado">Tu turno</p>
              <dl className="resumen-lista">
                <div>
                  <dt>
                    <Icono n="event_available" tam={20} />
                  </dt>
                  <dd className={servicio ? '' : 'apagado'}>{servicio ? servicio.nombre : `Elegí un ${voc.servicio.toLowerCase()}`}</dd>
                </div>
                <div>
                  <dt>
                    <Icono n="person" tam={20} />
                  </dt>
                  <dd className={personaId ? '' : 'apagado'}>
                    {personaId === 'cualquiera' ? `${voc.cualquiera} (te asignamos)` : persona?.nombre ?? `Elegí ${voc.articulo} ${voc.persona.toLowerCase()}`}
                  </dd>
                </div>
                <div>
                  <dt>
                    <Icono n="schedule" tam={20} />
                  </dt>
                  <dd className={resumenCuando ? 'numeros' : 'apagado'}>{resumenCuando ?? 'Elegí día y hora'}</dd>
                </div>
                {negocio.direccion && (
                  <div>
                    <dt>
                      <Icono n="location_on" tam={20} />
                    </dt>
                    <dd>{negocio.direccion}</dd>
                  </div>
                )}
              </dl>
              <Boton tam="g" className="boton-ancho" disabled={!listo || paso !== 'datos'} cargando={enviando} onClick={reservar}>
                Reservar
              </Boton>
            </aside>
          </div>
        )}
      </main>
      <footer className="pie-negocio">
        <Boton como={Link} variante="plano" tam="c" icono="lock" to={`/${negocio.id}/panel`}>
          Acceso del negocio
        </Boton>
      </footer>
    </div>
  );
}
