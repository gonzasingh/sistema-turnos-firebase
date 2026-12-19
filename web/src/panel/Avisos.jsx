import { useEffect, useRef, useState } from 'react';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Aviso, Boton, BotonIcono, Campo, Chip, Hoja, Icono, Interruptor, Logo, useAvisos } from '../ui/index.jsx';
import { linkPublico } from '../ejemplo.js';
import { AVISOS, LARGO_TEXTO, TIPOS, VARIABLES, armarMensaje, avisosDe, enPlan, respuestaAutomatica, saludoChat } from '../../../compartido/mensajes.js';
import { InsigniaPro } from './Plan.jsx';
import { sumarDias } from '../../../compartido/fechas.js';

const DETALLES = {
  confirmacion: 'Apenas se reserva el turno',
  recordatorio24: 'Un día antes',
  recordatorio2: 'Dos horas antes',
  cambio: 'Si el turno pasa a otro horario',
  cancelacion: 'Si el turno se cancela',
  respuesta: 'Cuando alguien escribe al WhatsApp del negocio. Si la apagás, tampoco se reserva por chat'
};

const VARIABLES_RESPUESTA = ['nombre', 'negocio', 'direccion'];

export function vistaPrevia(negocio, tipo, catalogo, hoy) {
  const servicio = catalogo?.servicios[0];
  const persona = catalogo?.equipo[0];
  const link = linkPublico(negocio.id);
  if (tipo === 'respuesta') {
    return { texto: negocio.whatsapp?.via === 'meta' ? respuestaAutomatica({ negocio, nombre: 'Lucía', linkReservas: link }) : saludoChat({ negocio, nombre: 'Lucía' }), boton: null };
  }
  const turno = {
    cliente: { nombre: 'Lucía Gómez' },
    fecha: sumarDias(hoy, tipo === 'recordatorio2' ? 0 : 1),
    hora: 16 * 60 + 30,
    servicioNombre: servicio?.nombre ?? 'Corte',
    personaNombre: persona?.nombre ?? 'Sofía'
  };
  const { texto, boton } = armarMensaje(tipo, { negocio, turno, link: `${link}/turno/ab12`, linkReservas: link, linkMapa: `${link}/mapa`, hoy });
  // Por la API de Meta, dentro de las 24 h, el link va en un botón con el nombre del negocio.
  return { texto, boton: negocio.whatsapp?.via === 'meta' ? boton : null };
}

// WhatsApp marca la negrita con asteriscos y pinta los links.
const conLinks = (texto, clave) =>
  texto.split(/(https?:\/\/\S+)/).map((parte, n) => (n % 2 ? <span key={`${clave}-${n}`} className="burbuja-link">{parte}</span> : parte));
const lineas = (texto) =>
  texto
    .split('\n')
    .map((linea, i) => <p key={i}>{linea ? linea.split(/\*([^*]+)\*/).map((parte, n) => (n % 2 ? <strong key={n}>{parte}</strong> : conLinks(parte, n))) : ' '}</p>);

// Con botón: el logo arriba, el texto sin el link y el nombre del negocio abajo, como lo muestra WhatsApp.
export function Burbuja({ texto, boton, negocio }) {
  return (
    <div className="burbuja-fondo">
      <div className={`burbuja${boton ? ' con-boton' : ''}`}>
        {boton && (negocio?.logo?.startsWith('data:image/') || (negocio?.logoSvg && negocio.logo !== '')) && (
          <span className="burbuja-encabezado" aria-hidden="true">
            <Logo negocio={negocio} />
          </span>
        )}
        <div className="burbuja-texto">{lineas(boton ? boton.cuerpo : texto)}</div>
        {boton && (
          <span className="burbuja-boton">
            <Icono n="open_in_new" tam={18} />
            {boton.texto}
          </span>
        )}
      </div>
    </div>
  );
}

function EditarTexto({ tipo, negocio, catalogo, hoy, alGuardar, alCerrar }) {
  const ultimo = useRef(tipo);
  if (tipo) ultimo.current = tipo;
  const t = ultimo.current;
  const area = useRef(null);
  const [texto, setTexto] = useState('');
  const [guardando, setGuardando] = useState(false);
  const avisos = avisosDe(negocio);

  useEffect(() => {
    if (tipo) setTexto(avisos.textos[tipo] ?? '');
  }, [tipo]);

  if (!t) return null;
  const variables = t === 'respuesta' ? VARIABLES_RESPUESTA : VARIABLES;
  const conTexto = { ...negocio, avisos: { ...negocio.avisos, textos: { ...avisos.textos, [t]: texto } } };

  const insertar = (v) => {
    const el = area.current?.querySelector('textarea');
    const desde = el?.selectionStart ?? texto.length;
    const hasta = el?.selectionEnd ?? texto.length;
    const nuevo = `${texto.slice(0, desde)}{${v}}${texto.slice(hasta)}`;
    if (nuevo.length > LARGO_TEXTO) return;
    setTexto(nuevo);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(desde + v.length + 2, desde + v.length + 2);
    });
  };

  const guardar = async (valor) => {
    setGuardando(true);
    const listo = await alGuardar(t, valor);
    setGuardando(false);
    if (listo) alCerrar();
  };

  const sinLink = texto.trim() && !texto.includes('{link}') && t !== 'respuesta' && t !== 'cambio' && t !== 'cancelacion';

  return (
    <Hoja
      abierta={Boolean(tipo)}
      alCerrar={alCerrar}
      titulo={TIPOS[t]}
      subtitulo="Escribilo como lo dirías vos"
      acciones={
        <>
          {avisos.textos[t] && (
            <Boton variante="plano" disabled={guardando} onClick={() => guardar('')}>
              Volver al original
            </Boton>
          )}
          <Boton cargando={guardando} onClick={() => guardar(texto.trim())}>
            Guardar
          </Boton>
        </>
      }
    >
      <div className="formulario" ref={area}>
        <Campo
          como="textarea"
          rows={5}
          etiqueta={t === 'respuesta' ? 'Saludo' : 'Texto del mensaje'}
          ayuda={texto ? `${texto.length} de ${LARGO_TEXTO}` : 'Vacío, sale el texto original'}
          maxLength={LARGO_TEXTO}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <div>
          <p className="t-chico apagado">Tocá un dato para agregarlo. Se completa solo en cada mensaje.</p>
          <div className="chips variables">
            {variables.map((v) => (
              <Chip key={v} icono="add" onClick={() => insertar(v)}>
                {v === 'direccion' ? 'dirección' : v}
              </Chip>
            ))}
          </div>
        </div>
        {sinLink && <Aviso tono="alerta">Sin el dato «link», el cliente no tiene cómo cambiar o cancelar desde el mensaje.</Aviso>}
        <div>
          <p className="t-chico apagado">Así llega</p>
          <Burbuja {...vistaPrevia(conTexto, t, catalogo, hoy)} negocio={negocio} />
        </div>
      </div>
    </Hoja>
  );
}

export default function Avisos({ negocio, catalogo, hoy }) {
  const avisar = useAvisos();
  const [local, setLocal] = useState(null);
  const [editando, setEditando] = useState(null);
  const avisos = local ?? avisosDe(negocio);
  useEffect(() => setLocal(null), [negocio.avisos]);

  const guardar = async (siguiente, aviso) => {
    setLocal(siguiente);
    try {
      await datos.guardarNegocio(negocio.id, { avisos: siguiente });
      avisar(aviso, { icono: 'check_circle' });
      return true;
    } catch (e) {
      setLocal(null);
      avisar(mensajeDeError(e), { tono: 'error' });
      return false;
    }
  };

  const guardarTexto = (tipo, texto) => {
    const textos = { ...avisos.textos };
    if (texto) textos[tipo] = texto;
    else delete textos[tipo];
    return guardar({ ...avisos, textos }, texto ? 'Texto guardado' : 'Vuelve a salir el texto original');
  };

  return (
    <>
      <div className={`avisos-maestro ${avisos.activos ? '' : 'apagados'}`}>
        <span className="conexion-icono">
          <Icono n={avisos.activos ? 'notifications_active' : 'notifications_off'} tam={28} />
        </span>
        <Interruptor
          marcado={avisos.activos}
          alCambiar={(activos) => guardar({ ...avisos, activos }, activos ? 'Avisos prendidos' : 'Avisos apagados: no sale ningún mensaje')}
          detalle={avisos.activos ? 'Elegí abajo cuáles. Cuantos menos salen, menos riesgo de que WhatsApp bloquee tu número.' : 'No sale ningún mensaje de tu número. Las reservas siguen funcionando igual.'}
        >
          <span className="t-titulo-g">{avisos.activos ? 'Mandar avisos por WhatsApp' : 'Avisos apagados'}</span>
        </Interruptor>
      </div>
      <ul className="lista-grupo">
        {AVISOS.map((tipo) => {
          const incluido = enPlan(negocio, tipo);
          return (
            <li key={tipo} className="aviso-fila">
              <Interruptor
                marcado={incluido && avisos.activos && avisos[tipo]}
                disabled={!incluido || !avisos.activos}
                alCambiar={(si) => guardar({ ...avisos, [tipo]: si }, `${TIPOS[tipo]}: ${si ? 'prendido' : 'apagado'}`)}
                detalle={incluido ? DETALLES[tipo] : tipo === 'respuesta' ? 'Responder y reservar en el chat viene con el plan Pro' : 'Los recordatorios automáticos vienen con el plan Pro. Mientras tanto, los mandás desde Inicio con un toque.'}
              >
                {TIPOS[tipo]}
                {!incluido && <InsigniaPro />}
                {incluido && avisos.textos[tipo] && <span className="insignia insignia-neutro con-margen">Texto propio</span>}
              </Interruptor>
              {incluido && <BotonIcono icono="edit" etiqueta={`Editar el texto: ${TIPOS[tipo]}`} onClick={() => setEditando(tipo)} />}
            </li>
          );
        })}
      </ul>
      <p className="t-chico apagado">Si volvés a prender los recordatorios, salen para los turnos que se reserven de ahí en más.</p>
      <EditarTexto tipo={editando} negocio={{ ...negocio, avisos }} catalogo={catalogo} hoy={hoy} alGuardar={guardarTexto} alCerrar={() => setEditando(null)} />
    </>
  );
}
