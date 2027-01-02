import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { ID_EJEMPLO, enlace } from '../ejemplo.js';
import { pesos, plural, resumenDeOpciones } from '../formato.js';
import { guardar, leerGuardado, useCatalogo, useCopiar } from '../hooks.js';
import { Avatar, Aviso, Boton, Campo, Girador, Icono, Interruptor, Miniatura, Segmentado, Vacio } from '../ui/index.jsx';
import SelectorHorario from './SelectorHorario.jsx';
import Cabecera from './Cabecera.jsx';
import { DatosDelLocal, Portada, estadoDelLocal } from './Ficha.jsx';
import TarjetaTurno from './TarjetaTurno.jsx';
import { linkGoogle, descargarIcs } from './calendario.js';
import { misTurnos, recordarTurno } from './mios.js';
import { personasPara } from '../../../compartido/agenda.js';
import { MINUTOS_PARA_PAGAR, ajustesDeCobro, cobroDe, esTransferencia } from '../../../compartido/cobros.js';
import { aHora, ahoraEn, duracionTexto, fechaCorta, fechaRelativa } from '../../../compartido/fechas.js';
import { saleAviso } from '../../../compartido/mensajes.js';
import { PUBLICOS, admiteVarias, alternarOpcion, conOpciones, nombreOpciones, opcionesDe, opcionesPara, publicosDe } from '../../../compartido/opciones.js';
import { serviciosEnPlan } from '../../../compartido/planes.js';
import { normalizarTelefono, telefonoLegible } from '../../../compartido/telefono.js';

function agrupar(servicios) {
  const grupos = new Map();
  for (const s of servicios) grupos.set(s.categoria || '', [...(grupos.get(s.categoria || '') ?? []), s]);
  const sinCategoria = grupos.get('');
  grupos.delete('');
  return [...grupos, ...(sinCategoria ? [[grupos.size ? 'Otros' : '', sinCategoria]] : [])];
}

const tiempoYPrecio = (servicio, { duracion, precio }) =>
  [servicio.mostrarDuracion !== false && `${duracionTexto(duracion)} aprox.`, precio && pesos(precio)].filter(Boolean).join(' · ');

function detalleDe(servicio) {
  const opciones = opcionesDe(servicio);
  return opciones.length ? resumenDeOpciones(opciones) : tiempoYPrecio(servicio, servicio);
}

function Opcion({ elegida, alElegir, varias = false, nombre, descripcion, detalle, foto = null, className = '' }) {
  return (
    <li role="presentation">
      <button type="button" role={varias ? 'checkbox' : 'radio'} aria-checked={elegida} className={`opcion ${className}`} onClick={alElegir}>
        {foto}
        <span className="fila-texto">
          <span className="t-titulo">{nombre}</span>
          {descripcion && <span className="t-chico opcion-descripcion">{descripcion}</span>}
          {detalle && <span className="t-chico apagado numeros">{detalle}</span>}
        </span>
        <span className="opcion-radio" aria-hidden="true">
          <Icono n="check" tam={18} />
        </span>
      </button>
    </li>
  );
}

function Paso({ abierto, hecho, bloqueado, titulo, resumen, alEditar, children }) {
  const ref = useRef(null);
  const antes = useRef(abierto);
  useEffect(() => {
    if (antes.current === abierto) return;
    antes.current = abierto;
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
  const [opcionIds, setOpcionIds] = useState([]);
  const [publicoElegido, setPublico] = useState(null);
  const [personaId, setPersonaId] = useState(null);
  const [cuando, setCuando] = useState(null);
  const [perdido, setPerdido] = useState(false);
  const [cliente, setCliente] = useState(() => ({
    nombre: params.get('nombre') ?? recordado?.nombre ?? '',
    telefono: params.get('tel') ? telefonoLegible(params.get('tel')) : recordado?.telefono ?? '',
    extra: recordado?.extra ?? ''
  }));
  const copiar = useCopiar();
  const navegar = useNavigate();
  const confirma = saleAviso(negocio, 'confirmacion');
  const recuerda = saleAviso(negocio, 'recordatorio24') || saleAviso(negocio, 'recordatorio2');
  // Sin mensaje de confirmación, guardarlo acá es la forma de volver a encontrarlo.
  const [recordar, setRecordar] = useState(recordado != null || !confirma);
  const [errores, setErrores] = useState({});
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState(null);
  const [resultado, setResultado] = useState(null);

  const servicios = catalogo ? serviciosEnPlan(negocio, catalogo.servicios).filter((s) => personasPara(s, catalogo.equipo).length) : [];
  const elegido = servicios.find((s) => s.id === servicioId) ?? null;
  const opciones = opcionesDe(elegido);
  const publicos = publicosDe(opciones);
  const publico = publicos.includes(publicoElegido) ? publicoElegido : publicos[0];
  const varias = admiteVarias(elegido) && opciones.length > 1;
  // Con opciones, el servicio queda completo recién cuando elige: de ahí salen el precio y la duración.
  const servicio = useMemo(() => elegido && conOpciones(elegido, opcionIds), [elegido, opcionIds]);
  const personas = elegido && catalogo ? personasPara(elegido, catalogo.equipo) : [];
  const unaSola = personas.length === 1;
  const persona = personaId === 'cualquiera' ? null : personas.find((p) => p.id === personaId) ?? null;

  const elegirServicio = (id) => {
    setServicioId(id);
    setOpcionIds([]);
    setCuando(null);
    const s = servicios.find((x) => x.id === id);
    if (opcionesDe(s).length) setPaso('opcion');
    else seguirCon(s);
  };

  const elegirOpcion = (id) => {
    setOpcionIds(alternarOpcion(elegido, opcionIds, id));
    setCuando(null);
    if (!varias) seguirCon(elegido);
  };

  const elegirPublico = (p) => {
    const suyas = opcionesPara(opciones, p).map((o) => o.id);
    setPublico(p);
    setOpcionIds(opcionIds.filter((id) => suyas.includes(id)));
    setCuando(null);
  };

  const seguirCon = (s) => {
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
        opcionIds,
        personaId: personaId ?? 'cualquiera',
        fecha: cuando.fecha,
        hora: cuando.hora,
        cliente: { nombre: cliente.nombre.trim(), telefono: cliente.telefono, extra: cliente.extra.trim() }
      });
      guardar(`turnos:cliente:${negocio.id}`, recordar ? { nombre: cliente.nombre.trim(), telefono: cliente.telefono, extra: cliente.extra.trim() } : null);
      // Por transferencia falta un paso: la página del turno muestra el alias y el monto, y es la misma que sirve para volver después.
      if (esTransferencia(r.pago)) {
        recordarTurno(negocio.id, { ...r, sinPagar: true, temporal: !recordar });
        window.scrollTo({ top: 0 });
        navegar(`/${negocio.id}/turno/${r.id}?t=${r.token}`);
        return;
      }
      setResultado(r);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      // Con seña, el turno se confirma después de pagar: recién ahí se recuerda en este dispositivo.
      if (r.pago?.link) {
        guardar(`turnos:apagar:${negocio.id}`, recordar ? r.id : null);
        window.location.assign(r.pago.link);
        return;
      }
      if (recordar) recordarTurno(negocio.id, r);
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
    setOpcionIds([]);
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

  if (resultado?.pago) {
    return (
      <div className="reserva">
        <Cabecera negocio={negocio} />
        <main className="confirmado">
          <h1 className="t-titular">Te llevamos a Mercado Pago</h1>
          <p className="t-cuerpo apagado confirmado-bajada">
            Pagá {resultado.pago.tipo === 'total' ? 'el turno' : 'la seña'} de {pesos(resultado.pago.monto)} para confirmarlo. Te guardamos el horario {MINUTOS_PARA_PAGAR} minutos.
          </p>
          <TarjetaTurno negocio={negocio} turno={resultado} />
          <div className="confirmado-acciones">
            <Boton como="a" href={resultado.pago.link} tam="g" icono="payments">
              Ir a pagar
            </Boton>
          </div>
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
            {negocio.id === ID_EJEMPLO
              ? resultado.adelanto
                ? 'Es un ejemplo, así que no pasa por Mercado Pago ni sale ningún mensaje. En tu turnero, el cliente paga la seña y le llega la confirmación por WhatsApp.'
                : 'Es un ejemplo, así que no sale ningún mensaje. En tu turnero, acá le llega la confirmación por WhatsApp.'
              : confirma
                ? `Te mandamos los datos por WhatsApp al ${telefonoLegible(normalizarTelefono(cliente.telefono))}${recuerda ? ' y te recordamos antes del turno' : ''}.`
                : 'Agendalo en tu calendario y guardá el link por si necesitás cambiarlo o cancelarlo.'}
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
            {!confirma && (
              <Boton variante="borde" icono="content_copy" onClick={() => copiar(resultado.link, 'Link copiado')}>
                Copiar link
              </Boton>
            )}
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
  const cobro = servicio ? cobroDe(negocio, servicio) : null;
  const transfiere = esTransferencia(cobro);
  const textoBoton = transfiere ? 'Seguir a la transferencia' : cobro ? `Pagar ${pesos(cobro.monto)} y reservar` : resumenCuando ? `Reservar · ${resumenCuando}` : 'Reservar';
  const ahora = ahoraEn(negocio.zonaHoraria);
  const mios = misTurnos(negocio.id, ahora.fecha);
  const conFotos = servicios.some((s) => s.foto);

  return (
    <div className="reserva">
      <Portada negocio={negocio} estado={estadoDelLocal(negocio.horario, catalogo?.bloqueos ?? [], ahora)} />
      <main className="reserva-contenido">
        {mios.length > 0 && (
          <section className="mis-turnos" aria-label="Tus turnos">
            {mios.map((t) => (
              <Link key={t.id} to={`/${negocio.id}/turno/${t.id}?t=${t.token}`} className="mis-turnos-item">
                <Icono n={t.sinPagar ? 'hourglass_top' : 'event_available'} tam={24} />
                <span className="fila-texto">
                  <span className="t-titulo numeros">
                    {t.sinPagar ? 'Falta confirmar tu turno' : 'Tenés turno'} {fechaRelativa(t.fecha, ahora.fecha).replace(/^(?!hoy|mañana)/, 'el ')} a las {aHora(t.hora)}
                  </span>
                  <span className="t-chico">
                    {t.servicioNombre} con {t.personaNombre}
                  </span>
                </span>
                <span className="mis-turnos-accion">{t.sinPagar ? 'Ver la transferencia' : 'Cambiar o cancelar'}</span>
                <Icono n="chevron_right" tam={22} />
              </Link>
            ))}
          </section>
        )}
        <div className="reserva-intro">
          <h2 className="t-titular">Sacá tu turno</h2>
          <p className="t-cuerpo apagado">
            Elegí qué necesitás y el horario.{confirma ? ' La confirmación te llega por WhatsApp.' : ''}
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
                hecho={Boolean(elegido)}
                titulo="¿Qué necesitás?"
                resumen={elegido && [elegido.nombre, !opciones.length && elegido.mostrarDuracion !== false && duracionTexto(elegido.duracion)].filter(Boolean).join(' · ')}
                alEditar={() => setPaso('servicio')}
              >
                {servicios.length === 0 ? (
                  <Vacio icono="storefront" titulo="Todavía no se puede reservar acá">
                    {negocio.nombre} está terminando de cargar su agenda.
                  </Vacio>
                ) : (
                  <div className="categorias" role="radiogroup" aria-label={voc.servicios}>
                    {agrupar(servicios).map(([categoria, lista]) => (
                      <div key={categoria} className="categoria">
                        {categoria && <h3 className="t-titulo">{categoria}</h3>}
                        <ul className="lista-grupo opciones" role="presentation">
                          {lista.map((s) => (
                            <Opcion
                              key={s.id}
                              elegida={s.id === servicioId}
                              alElegir={() => elegirServicio(s.id)}
                              nombre={s.nombre}
                              descripcion={s.descripcion}
                              detalle={detalleDe(s)}
                              foto={conFotos && <Miniatura foto={s.foto} icono={voc.icono} tam={64} />}
                              className={conFotos ? 'con-foto' : ''}
                            />
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </Paso>

              {opciones.length > 0 && (
                <Paso
                  abierto={paso === 'opcion'}
                  hecho={Boolean(servicio)}
                  titulo={varias ? '¿Qué opciones?' : '¿Qué opción?'}
                  resumen={servicio && [nombreOpciones(opciones.filter((o) => opcionIds.includes(o.id))), tiempoYPrecio(elegido, servicio)].filter(Boolean).join(' · ')}
                  alEditar={() => setPaso('opcion')}
                >
                  <div className="categorias">
                    {publicos.length > 1 && (
                      <Segmentado etiqueta="Para quién es" opciones={publicos.map((p) => ({ valor: p, texto: PUBLICOS[p] }))} valor={publico} alCambiar={elegirPublico} />
                    )}
                    <div className="categoria">
                      {publicos.length === 1 && <h3 className="t-titulo">{PUBLICOS[publico]}</h3>}
                      {varias && <p className="t-chico apagado">Podés elegir más de una para el mismo turno.</p>}
                      <ul className="lista-grupo opciones" role={varias ? 'group' : 'radiogroup'} aria-label={elegido.nombre}>
                        {opcionesPara(opciones, publico).map((o) => (
                          <Opcion key={o.id} varias={varias} elegida={opcionIds.includes(o.id)} alElegir={() => elegirOpcion(o.id)} nombre={o.nombre} detalle={tiempoYPrecio(elegido, o)} />
                        ))}
                      </ul>
                    </div>
                    {varias && (
                      <div className="opciones-seguir">
                        <div aria-live="polite">
                          <p className="t-titulo">{servicio ? plural(servicio.elegidas.length, 'elegida', 'elegidas') : 'Ninguna elegida'}</p>
                          {servicio && <p className="t-chico numeros">{tiempoYPrecio(elegido, servicio)}</p>}
                        </div>
                        <Boton disabled={!servicio} onClick={() => seguirCon(elegido)}>
                          Continuar
                        </Boton>
                      </div>
                    )}
                  </div>
                </Paso>
              )}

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
                  <Interruptor marcado={recordar} alCambiar={setRecordar} detalle="Ves tu turno acá y la próxima no escribís todo de nuevo">
                    Recordarme en este dispositivo
                  </Interruptor>
                  {cobro && (
                    <p className="t-chico apagado reserva-sena">
                      <Icono n="verified" tam={18} />
                      <span>
                        {transfiere
                          ? `Para confirmar transferís ${cobro.tipo === 'total' ? 'el total' : 'una seña'} de ${pesos(cobro.monto)}. En el próximo paso te damos el alias`
                          : cobro.tipo === 'total'
                            ? 'El turno se paga al reservar con Mercado Pago'
                            : `Para confirmar pagás una seña de ${pesos(cobro.monto)} con Mercado Pago`}
                        {cobro.tipo !== 'total' && cobro.total ? `. El resto (${pesos(cobro.total - cobro.monto)}) lo pagás en el local` : ''}.{' '}
                        Te guardamos el horario {transfiere ? duracionTexto(ajustesDeCobro(negocio).espera) : `${MINUTOS_PARA_PAGAR} minutos`}.
                      </span>
                    </p>
                  )}
                  {errorEnvio && <Aviso tono="error">{errorEnvio}</Aviso>}
                  <Boton type="submit" tam="g" className="boton-ancho" cargando={enviando} icono={cobro ? 'payments' : 'event_available'}>
                    {enviando ? (transfiere ? 'Guardando el horario…' : cobro ? 'Preparando el pago…' : 'Reservando…') : textoBoton}
                  </Boton>
                </form>
              </Paso>
            </div>

            <div className="lateral">
              <aside className="resumen" aria-label="Resumen">
                <p className="t-etiqueta apagado">Tu turno</p>
                <dl className="resumen-lista">
                  <div>
                    <dt>
                      <Icono n="event_available" tam={20} />
                    </dt>
                    <dd className={servicio ? '' : 'apagado'}>{(servicio ?? elegido)?.nombre ?? `Elegí un ${voc.servicio.toLowerCase()}`}</dd>
                  </div>
                  <div>
                    <dt>
                      <Icono n="person" tam={20} />
                    </dt>
                    <dd className={personaId ? '' : 'apagado'}>
                      {personaId === 'cualquiera' ? `${voc.cualquiera} (te asignamos)` : persona?.nombre ?? 'Elegí con quién'}
                    </dd>
                  </div>
                  <div>
                    <dt>
                      <Icono n="schedule" tam={20} />
                    </dt>
                    <dd className={resumenCuando ? 'numeros' : 'apagado'}>{resumenCuando ?? 'Elegí día y hora'}</dd>
                  </div>
                  {cobro && (
                    <div>
                      <dt>
                        <Icono n="payments" tam={20} />
                      </dt>
                      <dd>
                        <span className="numeros">
                          {cobro.tipo === 'total' ? 'Pagás' : 'Seña'} {pesos(cobro.monto)}
                        </span>
                        {cobro.total && cobro.tipo !== 'total' && <span className="t-chico apagado numeros"> de {pesos(cobro.total)}</span>}
                      </dd>
                    </div>
                  )}
                </dl>
                <Boton tam="g" className="boton-ancho" disabled={!listo || paso !== 'datos'} cargando={enviando} onClick={reservar}>
                  {cobro ? 'Pagar y reservar' : 'Reservar'}
                </Boton>
              </aside>
              <DatosDelLocal negocio={negocio} hoy={ahora.fecha} />
            </div>
          </div>
        )}
      </main>
      <footer className="pie-negocio">
        <a className="pie-marca" href={enlace('/')}>
          Turnos con <strong>Sa-Turno</strong>
        </a>
        <a className="pie-marca" href={enlace('/privacidad')}>
          Privacidad
        </a>
        <Boton como={Link} variante="plano" tam="c" icono="lock" to={`/${negocio.id}/panel`}>
          Acceso del negocio
        </Boton>
      </footer>
    </div>
  );
}
