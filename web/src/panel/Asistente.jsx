import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { achicarImagen } from '../imagen.js';
import { Aviso, Boton, BotonIcono, Campo, Girador, Icono, Interruptor, Segmentado, Selector, haceCuanto, useAvisos } from '../ui/index.jsx';
import { BurbujaChat, Encabezado, Pestanas, Seccion, esperandoRespuesta, pestanasWhatsApp } from './comun.jsx';
import { SoloPro } from './Plan.jsx';
import { AGENTE_BASE, HORAS_PERSONA, LARGOS } from '../../../compartido/agente.js';
import { MODELOS } from '../../../compartido/gemini.js';
import { permite } from '../../../compartido/planes.js';
import { normalizarTelefono, numeroDeContacto, telefonoLegible } from '../../../compartido/telefono.js';

const TONOS = [
  { valor: 'cercano', texto: 'Cercano' },
  { valor: 'formal', texto: 'Formal' },
  { valor: 'directo', texto: 'Directo' }
];

const PUEDE = [
  ['event_available', 'Busca horarios libres y reserva', 'Con las mismas reglas que la página: anticipación, días a la vista, tope por cliente.'],
  ['event_repeat', 'Cambia y cancela turnos', 'Solo los de quien le escribe, y respetando hasta cuándo se pueden tocar.'],
  ['task_alt', 'Confirma la asistencia', 'Si el cliente contesta el recordatorio con un "sí, voy", queda anotado en el turno.'],
  ['sell', 'Contesta precios y preguntas', 'Con tus servicios, horarios, dirección y lo que le cuentes abajo. No inventa.'],
  ['support_agent', 'Te pasa lo que no sabe', 'Te avisa por WhatsApp y deja de contestar esa charla hasta que se la devuelvas.']
];

const IDEAS = ['Hola, ¿tenés turno para mañana?', '¿Cuánto sale?', 'Quiero cambiar mi turno', '¿Dónde están?'];

function ChatPrueba({ negocio, disponible }) {
  const [mensajes, setMensajes] = useState([]);
  const [texto, setTexto] = useState('');
  const [ficha, setFicha] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const lista = useRef(null);

  useEffect(() => {
    lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior: 'smooth' });
  }, [mensajes, ocupado]);

  const mandar = async (dicho, foto = '') => {
    if (ocupado || (!dicho.trim() && !foto)) return;
    setTexto('');
    setMensajes((m) => [...m, { de: 'cliente', texto: dicho, foto }]);
    setOcupado(true);
    setError('');
    try {
      const r = await datos.probarAgente({ negocioId: negocio.id, texto: dicho, foto });
      setMensajes((m) => [...m, ...r.mensajes.map((x) => ({ de: 'agente', texto: x.texto }))]);
      setFicha(r.ficha ?? null);
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setOcupado(false);
    }
  };

  const subir = async (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    try {
      await mandar(texto, await achicarImagen(archivo, { lado: 800, maximo: 400000 }));
    } catch (err) {
      setError(err.message);
    }
  };

  const reiniciar = async () => {
    setMensajes([]);
    setFicha(null);
    setError('');
    await datos.probarAgente({ negocioId: negocio.id, reiniciar: true }).catch(() => {});
  };

  return (
    <section className="chat-prueba" aria-label="Probar el asistente">
      <header className="chat-prueba-cabeza">
        <div>
          <h2 className="t-titulo">Probalo acá</h2>
          <p className="t-chico apagado">
            Escribile como si fueras un cliente. No guarda turnos ni manda mensajes.
            {datos.modo === 'demo' && ' En la demo las respuestas son de muestra: en tu turnero contesta Gemini.'}
          </p>
        </div>
        <BotonIcono icono="refresh" etiqueta="Empezar de nuevo" onClick={reiniciar} />
      </header>
      <div className="chat-mensajes" ref={lista} aria-live="polite">
        {mensajes.length === 0 && (
          <div className="chat-ideas">
            {IDEAS.map((i) => (
              <button key={i} type="button" className="chip" disabled={!disponible} onClick={() => mandar(i)}>
                <span>{i}</span>
              </button>
            ))}
          </div>
        )}
        {mensajes.map((m, i) => (
          <BurbujaChat key={i} {...m} />
        ))}
        {ocupado && (
          <div className="mensaje-wa mensaje-wa-agente chat-escribe" role="status" aria-label="Escribiendo">
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
      {ficha?.atiende === 'persona' && (
        <p className="chat-ficha t-chico">
          <Icono n="support_agent" tam={18} />
          <span>
            <strong>Pasaría a una persona.</strong> {ficha.motivo}
          </span>
        </p>
      )}
      {error && <Aviso tono="error">{error}</Aviso>}
      <form
        className="chat-escribir"
        onSubmit={(e) => {
          e.preventDefault();
          mandar(texto);
        }}
      >
        <label className={`boton-icono boton-icono-estandar chat-adjuntar ${disponible ? '' : 'deshabilitado'}`} title="Mandar una foto">
          <Icono n="image" tam={22} />
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={!disponible || ocupado} onChange={subir} aria-label="Mandar una foto" />
        </label>
        <input
          className="chat-entrada"
          placeholder={disponible ? 'Escribí un mensaje' : 'Primero conectá Gemini'}
          disabled={!disponible}
          maxLength={1000}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          aria-label="Mensaje"
        />
        <button type="submit" className="boton-icono boton-icono-lleno" disabled={!disponible || ocupado || !texto.trim()} aria-label="Enviar">
          <Icono n="send" tam={22} />
        </button>
      </form>
    </section>
  );
}

function ClaveGemini({ negocio, config }) {
  const avisar = useAvisos();
  const [clave, setClave] = useState('');
  const [cambiando, setCambiando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  const guardar = async (e) => {
    e.preventDefault();
    setOcupado(true);
    setError('');
    try {
      await datos.guardarClaveGemini({ negocioId: negocio.id, clave });
      setClave('');
      setCambiando(false);
      avisar('Gemini quedó conectado', { icono: 'check_circle' });
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setOcupado(false);
    }
  };

  const quitar = async () => {
    if (!window.confirm('¿Quitar la clave? El asistente deja de contestar hasta que cargues otra.')) return;
    try {
      await datos.quitarClaveGemini({ negocioId: negocio.id });
      avisar('Se quitó la clave de Gemini');
    } catch (err) {
      avisar(mensajeDeError(err), { tono: 'error' });
    }
  };

  if (config.claveCargada && !cambiando) {
    return (
      <div className="conexion conexion-ok">
        <span className="conexion-icono">
          <Icono n="key" tam={26} />
        </span>
        <div>
          <p className="t-titulo">Gemini conectado</p>
          <p className="t-cuerpo apagado numeros">Clave que termina en {config.terminaEn || '····'}. Está guardada cifrada y no se vuelve a mostrar.</p>
          <div className="acciones-fila">
            <Boton variante="tonal" tam="c" onClick={() => setCambiando(true)}>
              Cambiar clave
            </Boton>
            <Boton variante="plano" tam="c" onClick={quitar}>
              Quitar
            </Boton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form className="conexion" onSubmit={guardar}>
      <span className="conexion-icono">
        <Icono n="key" tam={26} />
      </span>
      <div className="conexion-form">
        <p className="t-titulo">Conectá Gemini</p>
        <p className="t-cuerpo apagado">
          Entrá a{' '}
          <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
            aistudio.google.com/apikey
          </a>{' '}
          con la cuenta de Google del negocio, tocá <strong>Create API key</strong> y pegala acá. Lo que cobra Google por usarla te llega a vos.
        </p>
        <Campo etiqueta="Clave de Gemini" type="password" autoComplete="off" value={clave} onChange={(e) => setClave(e.target.value)} error={error} />
        <div className="acciones-fila">
          <Boton type="submit" tam="c" cargando={ocupado} disabled={clave.trim().length < 20}>
            {ocupado ? 'Comprobando…' : 'Guardar clave'}
          </Boton>
          {cambiando && (
            <Boton variante="plano" tam="c" onClick={() => setCambiando(false)}>
              Cancelar
            </Boton>
          )}
        </div>
      </div>
    </form>
  );
}

function ComoAtiende({ negocio, config }) {
  const avisar = useAvisos();
  const inicial = { nombre: config.nombre, tono: config.tono, instrucciones: config.instrucciones, preguntas: config.preguntas, modelo: config.modelo, avisarA: config.avisarA };
  const [form, setForm] = useState(inicial);
  const [guardando, setGuardando] = useState(false);
  const cambio = Object.keys(inicial).some((k) => (form[k] ?? '') !== (inicial[k] ?? ''));
  const poner = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e?.target ? e.target.value : e }));
  const avisarA = form.avisarA.trim();
  const numeroMalo = avisarA && !normalizarTelefono(avisarA, negocio.pais ?? '54');

  const guardar = async (e) => {
    e.preventDefault();
    if (numeroMalo) return;
    setGuardando(true);
    try {
      await datos.guardarAgente(negocio.id, {
        nombre: form.nombre.trim(),
        tono: form.tono,
        instrucciones: form.instrucciones.trim(),
        preguntas: form.preguntas.trim(),
        modelo: form.modelo,
        avisarA: avisarA ? normalizarTelefono(avisarA, negocio.pais ?? '54') : ''
      });
      avisar('Listo, el asistente ya atiende así', { icono: 'check_circle' });
    } catch (err) {
      avisar(mensajeDeError(err), { tono: 'error' });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form className="formulario" onSubmit={guardar}>
      <Campo etiqueta="Cómo se presenta (opcional)" ayuda="Por ejemplo Cami. Si lo dejás vacío, se presenta como el asistente del negocio." maxLength={LARGOS.nombre} value={form.nombre} onChange={poner('nombre')} />
      <div className="campo-grupo">
        <span className="t-etiqueta apagado">Tono</span>
        <Segmentado etiqueta="Tono" opciones={TONOS} valor={form.tono} alCambiar={poner('tono')} />
      </div>
      <Campo
        como="textarea"
        rows={4}
        etiqueta="Instrucciones"
        ayuda="Lo que tiene que saber o hacer: promociones, qué traer, cómo llegar, qué no ofrecer."
        maxLength={LARGOS.instrucciones}
        value={form.instrucciones}
        onChange={poner('instrucciones')}
      />
      <Campo
        como="textarea"
        rows={5}
        etiqueta="Preguntas frecuentes"
        ayuda="Una pregunta y su respuesta por línea. Contesta con esto antes de pasarte la charla."
        maxLength={LARGOS.preguntas}
        value={form.preguntas}
        onChange={poner('preguntas')}
      />
      <Campo
        etiqueta="WhatsApp para avisarte (opcional)"
        type="tel"
        inputMode="tel"
        ayuda={`Cuando una charla necesita a una persona, te llega un mensaje acá.${negocio.whatsapp?.via === 'meta' ? ' Con Meta, escribile al número del negocio desde ese teléfono cada tanto: solo deja mandarte el aviso hasta 24 h después de tu último mensaje.' : ''}`}
        error={numeroMalo ? 'Revisá el número' : ''}
        maxLength={LARGOS.avisarA}
        value={form.avisarA}
        onChange={poner('avisarA')}
      />
      <Selector etiqueta="Modelo de Gemini" value={form.modelo} onChange={poner('modelo')}>
        {Object.entries(MODELOS).map(([id, texto]) => (
          <option key={id} value={id}>
            {texto}
          </option>
        ))}
      </Selector>
      <div className="acciones-fila">
        <Boton type="submit" cargando={guardando} disabled={!cambio || Boolean(numeroMalo)}>
          Guardar
        </Boton>
        {cambio && (
          <Boton variante="plano" onClick={() => setForm(inicial)}>
            Descartar
          </Boton>
        )}
      </div>
    </form>
  );
}

function SinRespuesta({ negocio }) {
  const avisar = useAvisos();
  const [contactos, setContactos] = useState(null);
  const [form, setForm] = useState({ telefono: '', nombre: '' });
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  useEffect(() => datos.escucharIgnorados(negocio.id, setContactos, () => setContactos({})), [negocio.id]);
  const poner = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));
  const lista = Object.entries(contactos ?? {}).sort(([a, x], [b, y]) => (x || a).localeCompare(y || b, 'es'));

  const agregar = async (e) => {
    e.preventDefault();
    if (!numeroDeContacto(form.telefono, negocio.pais ?? '54')) {
      setError('Revisá el número: va con código de área, y con + y código de país si es de afuera');
      return;
    }
    setOcupado('nuevo');
    setError('');
    try {
      await datos.ignorarContacto({ negocioId: negocio.id, ...form });
      setForm({ telefono: '', nombre: '' });
      avisar('Listo, a ese contacto no le contesta', { icono: 'check_circle' });
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setOcupado('');
    }
  };

  const quitar = async (telefono, nombre) => {
    setOcupado(telefono);
    try {
      await datos.ignorarContacto({ negocioId: negocio.id, telefono: `+${telefono}`, quitar: true });
      avisar(`El asistente le vuelve a contestar a ${nombre || telefonoLegible(telefono)}`, { icono: 'smart_toy' });
    } catch (err) {
      avisar(mensajeDeError(err), { tono: 'error' });
    } finally {
      setOcupado('');
    }
  };

  return (
    <>
      <p className="t-cuerpo apagado">
        Tu familia, tus amigos o un proveedor. No les contesta el asistente ni la respuesta automática, y lo que escriben no se guarda en Chats. Si sacan un turno, los avisos les llegan igual.
      </p>
      <form className="formulario" onSubmit={agregar}>
        <div className="dos-columnas">
          <Campo etiqueta="WhatsApp" type="tel" inputMode="tel" autoComplete="off" maxLength={30} value={form.telefono} onChange={poner('telefono')} error={error} />
          <Campo etiqueta="Nombre (opcional)" autoComplete="off" maxLength={60} value={form.nombre} onChange={poner('nombre')} />
        </div>
        <div className="acciones-fila">
          <Boton type="submit" variante="tonal" tam="c" icono="add" cargando={ocupado === 'nuevo'} disabled={!form.telefono.trim()}>
            Agregar contacto
          </Boton>
        </div>
      </form>
      {lista.length > 0 && (
        <ul className="lista-grupo">
          {lista.map(([telefono, nombre]) => (
            <li key={telefono} className="fila">
              <Icono n="person_off" tam={22} />
              <span className="fila-texto">
                <span className="t-titulo numeros">{nombre || telefonoLegible(telefono)}</span>
                {nombre && <span className="t-chico apagado numeros">{telefonoLegible(telefono)}</span>}
              </span>
              <BotonIcono icono="close" etiqueta={`Sacar de la lista a ${nombre || telefonoLegible(telefono)}`} disabled={ocupado === telefono} onClick={() => quitar(telefono, nombre)} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Estado({ negocio, config }) {
  const avisar = useAvisos();
  const [cambiando, setCambiando] = useState(false);
  const conectado = negocio.whatsapp?.via && negocio.whatsapp?.conectado !== false;
  const prender = async (activo) => {
    setCambiando(true);
    try {
      await datos.guardarAgente(negocio.id, { activo });
      avisar(activo ? 'El asistente ya contesta por WhatsApp' : 'El asistente dejó de contestar', { icono: activo ? 'smart_toy' : 'pause' });
    } catch (err) {
      avisar(mensajeDeError(err), { tono: 'error' });
    } finally {
      setCambiando(false);
    }
  };
  return (
    <div className={`conexion ${config.activo && config.claveCargada ? 'conexion-ok' : ''}`}>
      <span className="conexion-icono">
        <Icono n="smart_toy" lleno={Boolean(config.activo && config.claveCargada)} tam={28} />
      </span>
      <div className="conexion-form">
        <Interruptor
          marcado={Boolean(config.activo)}
          disabled={!config.claveCargada || cambiando}
          alCambiar={prender}
          detalle={
            !config.claveCargada
              ? 'Primero conectá Gemini acá abajo.'
              : config.activo
                ? 'Contesta los mensajes que llegan al WhatsApp del negocio.'
                : 'Apagado: contesta la respuesta automática de siempre.'
          }
        >
          <span className="t-titulo">El asistente contesta por WhatsApp</span>
        </Interruptor>
        {config.activo && config.claveCargada && !conectado && <Aviso tono="alerta">El WhatsApp del negocio no está conectado: el asistente va a contestar cuando lo conectes.</Aviso>}
        {config.ultimoError && (
          <Aviso tono="error">
            Gemini falló {haceCuanto(config.ultimoError.en)}: {config.ultimoError.mensaje}. Mientras tanto contesta la respuesta automática.
          </Aviso>
        )}
      </div>
    </div>
  );
}

export default function Asistente() {
  const { negocio, mensajes, charlas, base } = useOutletContext();
  const [config, setConfig] = useState(null);
  const conAgente = permite(negocio, 'agente');
  useEffect(() => (conAgente ? datos.escucharAgente(negocio.id, (c) => setConfig({ ...AGENTE_BASE, ...c }), () => setConfig({ ...AGENTE_BASE })) : undefined), [negocio.id, conAgente]);

  const pestanas = <Pestanas base={base} opciones={pestanasWhatsApp(mensajes.filter((m) => m.estado === 'fallido').length, esperandoRespuesta(charlas))} />;

  if (!conAgente) {
    return (
      <div className="pagina">
        <Encabezado titulo="WhatsApp" detalle="Un asistente con inteligencia artificial que atiende tu WhatsApp" />
        {pestanas}
        <SoloPro negocio={negocio} icono="smart_toy" titulo="Asistente con Gemini">
          Contesta por WhatsApp a cualquier hora: busca horarios, reserva, cambia y cancela turnos, confirma asistencias y te pasa las charlas que necesitan a una persona.
        </SoloPro>
      </div>
    );
  }

  return (
    <div className="pagina">
      <Encabezado titulo="WhatsApp" detalle="Un asistente con inteligencia artificial que atiende tu WhatsApp" />
      {pestanas}
      {!config ? (
        <div className="pantalla-centro chica">
          <Girador />
        </div>
      ) : (
        <div className="asistente-grilla">
          <div className="asistente-ajustes">
            <Estado negocio={negocio} config={config} />
            <Seccion titulo="Gemini">
              <ClaveGemini negocio={negocio} config={config} />
            </Seccion>
            <Seccion titulo="Cómo atiende">
              <ComoAtiende negocio={negocio} config={config} />
            </Seccion>
            <Seccion titulo="A quién no le contesta">
              <SinRespuesta negocio={negocio} />
            </Seccion>
            <Seccion titulo="Qué hace">
              <ul className="lista-grupo">
                {PUEDE.map(([icono, titulo, detalle]) => (
                  <li key={titulo} className="fila">
                    <Icono n={icono} tam={22} />
                    <span className="fila-texto fila-texto-largo">
                      <span className="t-titulo">{titulo}</span>
                      <span className="t-chico apagado">{detalle}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="t-chico apagado">
                Cuando respondés vos, desde Chats o desde el celular, el asistente se calla en esa charla por {HORAS_PERSONA} horas. Si se apaga o falla, sale la respuesta automática de siempre.
              </p>
            </Seccion>
          </div>
          <ChatPrueba negocio={negocio} disponible={Boolean(config.claveCargada)} />
        </div>
      )}
    </div>
  );
}
