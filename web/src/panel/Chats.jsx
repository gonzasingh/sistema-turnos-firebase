import { useEffect, useRef, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Aviso, Avatar, Boton, BotonIcono, Chip, Hoja, Icono, Vacio, aFecha, haceCuanto, useAvisos } from '../ui/index.jsx';
import BorrarVarios, { useBorrar } from './Borrar.jsx';
import { BurbujaChat, Encabezado, Pestanas, esperandoRespuesta, pestanasWhatsApp } from './comun.jsx';
import { SoloPro } from './Plan.jsx';
import { HORAS_PERSONA } from '../../../compartido/agente.js';
import { enMs, permite } from '../../../compartido/planes.js';
import { linkWhatsApp, telefonoLegible } from '../../../compartido/telefono.js';

const QUIEN = { cliente: '', agente: 'Asistente', persona: 'Vos', automatico: 'Respuesta automática' };
const VENTANA = 24 * 3600000;
const NOMBRES = ['chat', 'chats'];
const PARA_BORRAR = [
  { valor: 'pasados', texto: 'Los que ya pasaron', detalle: 'Sin mensajes hace más de un día' },
  { valor: 'todos', texto: 'Todos', detalle: 'También los que están en curso' }
];

function Charla({ negocio, charla, ignorado }) {
  const avisar = useAvisos();
  const [mensajes, setMensajes] = useState(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const lista = useRef(null);
  const telefono = charla?.telefono ?? charla?.id;

  useEffect(() => {
    if (!telefono) return undefined;
    setMensajes(null);
    setTexto('');
    setError('');
    return datos.escucharCharla(negocio.id, telefono, setMensajes, () => setMensajes([]));
  }, [negocio.id, telefono]);

  useEffect(() => {
    if (telefono && charla.sinLeer > 0 && charla.atiende !== 'persona') datos.marcarLeida(negocio.id, telefono).catch(() => {});
  }, [negocio.id, telefono, charla?.sinLeer, charla?.atiende]);

  useEffect(() => {
    lista.current?.scrollTo({ top: lista.current.scrollHeight });
  }, [mensajes]);

  if (!charla) return null;
  const persona = charla.atiende === 'persona';
  const meta = negocio.whatsapp?.via === 'meta';
  const ventanaCerrada = meta && (enMs(charla.ultimoEntrante) ?? 0) + VENTANA < Date.now();
  const hasta = persona && enMs(charla.personaDesde) ? new Date(enMs(charla.personaDesde) + HORAS_PERSONA * 3600000) : null;

  const responder = async (e) => {
    e.preventDefault();
    setEnviando(true);
    setError('');
    try {
      await datos.responderConversacion({ negocioId: negocio.id, telefono, texto: texto.trim() });
      setTexto('');
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  };

  const cambiar = async (atender) => {
    try {
      if (atender) await datos.atenderYo(negocio.id, telefono);
      else await datos.devolverAlAsistente(negocio.id, telefono);
      avisar(atender ? `El asistente no le contesta por ${HORAS_PERSONA} h` : 'El asistente sigue con esta charla', { icono: atender ? 'support_agent' : 'smart_toy' });
    } catch (err) {
      avisar(mensajeDeError(err), { tono: 'error' });
    }
  };

  const ignorar = async (quitar) => {
    try {
      await datos.ignorarContacto({ negocioId: negocio.id, telefono: `+${telefono}`, nombre: charla.nombre ?? '', quitar });
      avisar(quitar ? 'El asistente le vuelve a contestar' : 'El asistente no le contesta más', { icono: quitar ? 'smart_toy' : 'block' });
    } catch (err) {
      avisar(mensajeDeError(err), { tono: 'error' });
    }
  };

  const estado = ignorado ? (
    <div className="charla-estado">
      <span className="insignia insignia-neutro">
        <Icono n="block" tam={14} />
        El asistente no le contesta
      </span>
      <Boton variante="plano" tam="c" icono="smart_toy" onClick={() => ignorar(true)}>
        Volver a contestarle
      </Boton>
    </div>
  ) : (
    <div className="charla-estado">
      <span className={`insignia ${persona ? 'insignia-error' : 'insignia-ok'}`}>
        <Icono n={persona ? 'support_agent' : 'smart_toy'} tam={14} />
        {persona ? 'La atendés vos' : 'La atiende el asistente'}
      </span>
      {hasta && <span className="t-chico apagado">El asistente vuelve {haceCuanto(hasta)} si no se la devolvés antes.</span>}
      <Boton variante="plano" tam="c" icono={persona ? 'smart_toy' : 'support_agent'} onClick={() => cambiar(!persona)}>
        {persona ? 'Que siga el asistente' : 'Atenderla yo'}
      </Boton>
    </div>
  );

  return (
    <div className="charla">
      {estado}
      {(charla.motivo || charla.resumen) && (
        <p className="charla-resumen t-chico">
          {charla.motivo && persona ? (
            <>
              <strong>Por qué te la pasó:</strong> {charla.motivo}
            </>
          ) : (
            charla.resumen
          )}
        </p>
      )}
      <div className="chat-mensajes charla-mensajes" ref={lista}>
        {mensajes === null ? null : mensajes.length === 0 ? (
          <p className="t-chico apagado">Todavía no hay mensajes guardados.</p>
        ) : (
          mensajes.map((m) => (
            <div key={m.id} className={`charla-linea charla-linea-${m.de}`}>
              {QUIEN[m.de] && <span className="t-etiqueta apagado">{QUIEN[m.de]}</span>}
              <BurbujaChat de={m.de} texto={m.audio && !m.texto ? 'Mandó un audio' : m.texto} foto={typeof m.foto === 'string' ? m.foto : ''} />
              <span className="t-etiqueta apagado numeros">{haceCuanto(m.creado)}</span>
            </div>
          ))
        )}
      </div>
      {ignorado ? (
        <Aviso icono="block">Está en tu lista de contactos sin respuesta: lo que escriba de ahora en más no se guarda acá. Escribile desde tu celular.</Aviso>
      ) : ventanaCerrada ? (
        <Aviso tono="alerta">Pasaron más de 24 horas desde su último mensaje: Meta no deja escribirle desde acá hasta que vuelva a escribir. Podés llamarlo o escribirle desde tu celular.</Aviso>
      ) : (
        <form className="chat-escribir" onSubmit={responder}>
          <input
            className="chat-entrada"
            placeholder="Responder por WhatsApp"
            maxLength={2000}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            aria-label="Respuesta"
          />
          <button type="submit" className="boton-icono boton-icono-lleno" disabled={enviando || !texto.trim()} aria-label="Enviar">
            <Icono n="send" tam={22} />
          </button>
        </form>
      )}
      {error && <Aviso tono="error">{error}</Aviso>}
      {!ignorado && (
        <div className="charla-pie">
          <p className="t-chico apagado">Cuando respondés vos, desde acá o desde el celular, el asistente deja de contestarle por {HORAS_PERSONA} horas.</p>
          <Boton variante="plano" tam="c" icono="block" onClick={() => ignorar(false)}>
            No contestarle nunca
          </Boton>
        </div>
      )}
    </div>
  );
}

export default function Chats() {
  const { negocio, mensajes, charlas, base } = useOutletContext();
  const [parametros, setParametros] = useSearchParams();
  const [filtro, setFiltro] = useState('todas');
  const abierta = parametros.get('charla');
  const conAgente = permite(negocio, 'agente');
  const [ignorados, setIgnorados] = useState({});
  useEffect(() => (conAgente ? datos.escucharIgnorados(negocio.id, setIgnorados, () => setIgnorados({})) : undefined), [negocio.id, conAgente]);
  const [borrarVarios, setBorrarVarios] = useState(false);
  const { borrando, borrar } = useBorrar(negocio, 'chats', NOMBRES);
  const esperando = esperandoRespuesta(charlas);
  const pestanas = <Pestanas base={base} opciones={pestanasWhatsApp(mensajes.filter((m) => m.estado === 'fallido').length, esperando)} />;

  if (!conAgente) {
    return (
      <div className="pagina">
        <Encabezado titulo="WhatsApp" detalle="Las charlas de tus clientes con el asistente" />
        {pestanas}
        <SoloPro negocio={negocio} icono="forum" titulo="Chats">
          Mirá lo que el asistente habló con cada cliente, tomá una charla cuando hace falta y respondé desde el panel.
        </SoloPro>
      </div>
    );
  }

  const visibles = filtro === 'esperando' ? charlas.filter((c) => c.atiende === 'persona') : charlas;
  const actual = charlas.find((c) => c.id === abierta) ?? null;
  const abrir = (id) => setParametros(id ? { charla: id } : {}, { replace: !id });
  const borrarUno = (c) => {
    if (window.confirm(`¿Borrar el chat con ${c.nombre || telefonoLegible(c.telefono)}? El asistente se olvida de lo que hablaron. Sus turnos y el WhatsApp no cambian. No se puede deshacer.`)) borrar({ ids: [c.id] });
  };

  return (
    <div className="pagina">
      <Encabezado titulo="WhatsApp" detalle="Las charlas de tus clientes con el asistente" />
      {pestanas}
      <div className="filtros-y-borrar">
        <div className="desplazable-x">
          <Chip seleccionado={filtro === 'todas'} onClick={() => setFiltro('todas')}>
            Todas
          </Chip>
          <Chip seleccionado={filtro === 'esperando'} onClick={() => setFiltro('esperando')}>
            Te necesitan{esperando ? ` (${esperando})` : ''}
          </Chip>
        </div>
        {charlas.length > 0 && (
          <Boton variante="tonal" tam="c" icono="delete" title="Borrar chats" onClick={() => setBorrarVarios(true)}>
            Borrar
          </Boton>
        )}
      </div>
      {visibles.length === 0 ? (
        <Vacio icono="forum" titulo={filtro === 'esperando' ? 'Nadie te está esperando' : 'Todavía no hay charlas'}>
          {filtro === 'esperando' ? 'Cuando el asistente no sepa algo, la charla aparece acá.' : 'Cuando alguien le escriba al WhatsApp del negocio, la charla aparece acá.'}
        </Vacio>
      ) : (
        <ul className="lista-grupo">
          {visibles.map((c) => (
            <li key={c.id} className="mensaje-fila">
              <button type="button" className={`fila ${c.sinLeer > 0 ? 'sin-leer' : ''}`} onClick={() => abrir(c.id)}>
                <Avatar nombre={c.nombre || c.telefono} />
                <span className="fila-texto">
                  <span className="t-titulo">{c.nombre || telefonoLegible(c.telefono)}</span>
                  <span className="t-chico apagado">
                    {c.ultimoDe && c.ultimoDe !== 'cliente' ? `${QUIEN[c.ultimoDe]}: ` : ''}
                    {String(c.ultimoTexto ?? '').replace(/\*([^*\n]+)\*/g, '$1')}
                  </span>
                </span>
                <span className="fila-fin charla-fin">
                  <span className="t-etiqueta numeros">{haceCuanto(aFecha(c.actualizado))}</span>
                  {(c.atiende === 'persona' || c.sinLeer > 0 || Object.hasOwn(ignorados, c.id)) && (
                    <span className="charla-marcas">
                      {Object.hasOwn(ignorados, c.id) && (
                        <span className="insignia insignia-neutro">
                          <Icono n="block" tam={14} />
                          Sin respuesta
                        </span>
                      )}
                      {c.atiende === 'persona' && (
                        <span className="insignia insignia-error">
                          <Icono n="support_agent" tam={14} />
                          Te necesita
                        </span>
                      )}
                      {c.sinLeer > 0 && (
                        <span className="contador-sin-leer numeros" aria-label={`${c.sinLeer} sin leer`}>
                          {c.sinLeer > 99 ? '99+' : c.sinLeer}
                        </span>
                      )}
                    </span>
                  )}
                </span>
              </button>
              <BotonIcono icono="delete" etiqueta={`Borrar el chat con ${c.nombre || telefonoLegible(c.telefono)}`} className="fila-borrar" disabled={borrando === c.id} onClick={() => borrarUno(c)} />
            </li>
          ))}
        </ul>
      )}
      <BorrarVarios
        negocio={negocio}
        de="chats"
        nombres={NOMBRES}
        titulo="Borrar chats"
        lista={charlas}
        tope={100}
        opciones={PARA_BORRAR}
        abierta={borrarVarios}
        alCerrar={() => setBorrarVarios(false)}
      >
        El asistente se olvida de lo que hablaron. Los turnos, los clientes y el WhatsApp no cambian. Si alguien vuelve a escribir, el chat empieza de cero.
      </BorrarVarios>
      <Hoja
        abierta={Boolean(actual)}
        alCerrar={() => abrir(null)}
        titulo={actual?.nombre || (actual ? telefonoLegible(actual.telefono) : '')}
        subtitulo={actual ? telefonoLegible(actual.telefono) : ''}
        acciones={
          actual && (
            <Boton como="a" variante="tonal" icono="chat" href={linkWhatsApp(actual.telefono)} target="_blank" rel="noreferrer">
              Abrir en WhatsApp
            </Boton>
          )
        }
      >
        <Charla negocio={negocio} charla={actual} ignorado={Boolean(actual) && Object.hasOwn(ignorados, actual.id)} />
      </Hoja>
    </div>
  );
}
