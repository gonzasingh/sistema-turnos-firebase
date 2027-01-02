import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Boton, BotonIcono, Chip, Hoja, Icono, Vacio, aFecha, haceCuanto, useAvisos } from '../ui/index.jsx';
import { Burbuja } from './Avisos.jsx';
import BorrarVarios, { useBorrar } from './Borrar.jsx';
import { Encabezado, Pestanas, esperandoRespuesta, pestanasWhatsApp } from './comun.jsx';
import { seBorra } from '../../../compartido/limpieza.js';
import { TIPOS } from '../../../compartido/mensajes.js';
import { telefonoLegible } from '../../../compartido/telefono.js';

const ESTADOS = {
  pendiente: { texto: 'Programado', icono: 'schedule_send', clase: 'insignia-espera' },
  enviando: { texto: 'Enviando', icono: 'sync', clase: 'insignia-espera' },
  enviado: { texto: 'Enviado', icono: 'done_all', clase: 'insignia-ok' },
  fallido: { texto: 'Falló', icono: 'error', clase: 'insignia-error' },
  cancelado: { texto: 'No se envió', icono: 'block', clase: 'insignia-neutro' },
  vencido: { texto: 'Vencido', icono: 'hourglass_top', clase: 'insignia-neutro' }
};

const FILTROS = [
  { valor: 'todos', texto: 'Todos' },
  { valor: 'fallido', texto: 'Fallaron' },
  { valor: 'pendiente', texto: 'Programados' },
  { valor: 'enviado', texto: 'Enviados' }
];

function detalleEstado(m) {
  if (m.estado === 'enviado') return `Enviado ${haceCuanto(m.enviadoEn)}${m.leidoEn ? ' · leído' : m.entregadoEn ? ' · entregado' : ''}`;
  if (m.estado === 'pendiente') {
    const cuando = aFecha(m.proximoIntento ?? m.enviarEn);
    return m.intentos ? `Reintento ${m.intentos + 1} ${haceCuanto(cuando)}` : cuando > new Date() ? `Sale ${haceCuanto(cuando)}` : 'Saliendo…';
  }
  if (m.estado === 'fallido') return m.error ?? 'No se pudo enviar';
  if (m.estado === 'cancelado') return m.error ?? 'El turno cambió o se canceló antes';
  if (m.estado === 'vencido') return 'El turno ya había pasado';
  return '';
}

const POR_PAGINA = 40;
const NOMBRES = ['mensaje', 'mensajes'];
const PARA_BORRAR = [
  { valor: 'pasados', texto: 'Los que ya pasaron', detalle: 'De turnos que ya fueron' },
  { valor: 'fallidos', texto: 'Los que no salieron', detalle: 'Fallaron, vencieron o el turno se canceló' },
  { valor: 'todos', texto: 'Todos', detalle: 'Enviados y no enviados' }
];

export default function Mensajes() {
  const { negocio, mensajes, charlas, base } = useOutletContext();
  const avisar = useAvisos();
  const [filtro, setFiltro] = useState('todos');
  const [reintentando, setReintentando] = useState(null);
  const [abierto, setAbierto] = useState(null);
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const [cuantos, setCuantos] = useState(POR_PAGINA);
  const [borrarVarios, setBorrarVarios] = useState(false);
  const { borrando, borrar } = useBorrar(negocio, 'mensajes', NOMBRES);

  const cuenta = (e) => mensajes.filter((m) => (e === 'pendiente' ? m.estado === 'pendiente' || m.estado === 'enviando' : m.estado === e)).length;
  const lista = mensajes.filter((m) => filtro === 'todos' || (filtro === 'pendiente' ? m.estado === 'pendiente' || m.estado === 'enviando' : m.estado === filtro));

  const reintentar = async (m) => {
    setReintentando(m.id);
    try {
      await datos.reintentarMensaje({ negocioId: negocio.id, mensajeId: m.id });
      avisar('Lo volvimos a mandar a la cola', { icono: 'schedule_send' });
    } catch (e) {
      avisar(mensajeDeError(e), { tono: 'error' });
    } finally {
      setReintentando(null);
    }
  };

  const borrarUno = (m) => {
    if (window.confirm(`¿Borrar este mensaje de la lista? (${TIPOS[m.tipo] ?? m.tipo}, ${m.nombre ?? telefonoLegible(m.telefono)}) En el WhatsApp del cliente no cambia nada.`)) borrar({ ids: [m.id] });
  };

  const via = negocio.whatsapp?.via === 'web' ? 'WhatsApp Web' : 'API oficial';

  return (
    <div className="pagina">
      <Encabezado titulo="WhatsApp" detalle={`Los últimos mensajes, por ${via}`} />
      <Pestanas base={base} opciones={pestanasWhatsApp(cuenta('fallido'), esperandoRespuesta(charlas))} />
      <div className="filtros-y-borrar">
        <div className="desplazable-x">
          {FILTROS.map((f) => {
            const n = f.valor === 'todos' ? mensajes.length : cuenta(f.valor);
            return (
              <Chip
                key={f.valor}
                seleccionado={filtro === f.valor}
                onClick={() => {
                  setFiltro(f.valor);
                  setCuantos(POR_PAGINA);
                }}
              >
                {f.texto} {n > 0 && <span className="numeros apagado-suave">{n}</span>}
              </Chip>
            );
          })}
        </div>
        {mensajes.some((m) => seBorra('mensajes', m)) && (
          <Boton variante="tonal" tam="c" icono="delete" title="Borrar mensajes de la lista" onClick={() => setBorrarVarios(true)}>
            Borrar
          </Boton>
        )}
      </div>

      {lista.length === 0 ? (
        <Vacio icono="chat" titulo={filtro === 'fallido' ? 'Ningún mensaje falló' : 'No hay mensajes acá'}>
          {filtro === 'todos' ? 'Cuando alguien reserve, vas a ver la confirmación y los recordatorios programados.' : null}
        </Vacio>
      ) : (
        <ul className="lista-grupo">
          {lista.slice(0, cuantos).map((m) => {
            const e = ESTADOS[m.estado] ?? ESTADOS.pendiente;
            return (
              <li key={m.id} className={`mensaje-fila mensaje-${m.estado}`}>
                <button
                  type="button"
                  className="fila"
                  onClick={() => {
                    setAbierto(m);
                    setHojaAbierta(true);
                  }}
                >
                  <span className={`icono-redondo estado-${m.estado}`}>
                    <Icono n={e.icono} tam={22} />
                  </span>
                  <span className="fila-texto">
                    <span className="t-titulo">
                      {TIPOS[m.tipo] ?? m.tipo} · {m.nombre ?? telefonoLegible(m.telefono)}
                    </span>
                    <span className={`t-chico ${m.estado === 'fallido' ? 'texto-error' : 'apagado'}`}>{detalleEstado(m)}</span>
                  </span>
                  <span className={`insignia ${e.clase} solo-ancho`}>{e.texto}</span>
                </button>
                {m.estado === 'fallido' && (
                  <Boton variante="tonal" tam="c" icono="refresh" cargando={reintentando === m.id} className="mensaje-reintentar" onClick={() => reintentar(m)}>
                    Reintentar
                  </Boton>
                )}
                {seBorra('mensajes', m) && <BotonIcono icono="delete" etiqueta={`Borrar ${TIPOS[m.tipo] ?? m.tipo} de ${m.nombre ?? telefonoLegible(m.telefono)}`} className="fila-borrar" disabled={borrando === m.id} onClick={() => borrarUno(m)} />}
              </li>
            );
          })}
        </ul>
      )}
      {lista.length > cuantos && (
        <div className="ver-mas">
          <Boton variante="tonal" icono="keyboard_arrow_down" onClick={() => setCuantos((n) => n + POR_PAGINA)}>
            Ver {Math.min(POR_PAGINA, lista.length - cuantos)} más
          </Boton>
          <span className="t-chico apagado numeros">
            {cuantos} de {lista.length}
          </span>
        </div>
      )}

      <BorrarVarios
        negocio={negocio}
        de="mensajes"
        nombres={NOMBRES}
        titulo="Borrar mensajes"
        lista={mensajes}
        tope={300}
        opciones={PARA_BORRAR}
        abierta={borrarVarios}
        alCerrar={() => setBorrarVarios(false)}
      >
        Se borran de esta lista, no del WhatsApp del cliente.{cuenta('pendiente') > 0 && ' Los programados se quedan, para que los recordatorios salgan igual.'}
      </BorrarVarios>

      {abierto && (
        <Hoja abierta={hojaAbierta} alCerrar={() => setHojaAbierta(false)} titulo={TIPOS[abierto.tipo] ?? 'Mensaje'} subtitulo={`Para ${abierto.nombre ?? ''} · ${telefonoLegible(abierto.telefono)}`}>
          <div className="formulario">
            <Burbuja texto={abierto.texto} boton={abierto.modo === 'boton' ? abierto.boton : null} negocio={negocio} />
            <dl className="datos-lista compacta">
              <div>
                <dt>Estado</dt>
                <dd>{(ESTADOS[abierto.estado] ?? ESTADOS.pendiente).texto} · {detalleEstado(abierto)}</dd>
              </div>
              <div>
                <dt>Vía</dt>
                <dd>
                  {abierto.via === 'web' ? 'WhatsApp Web' : 'API oficial de Meta'}
                  {abierto.modo === 'plantilla' && abierto.plantilla ? ` · plantilla ${abierto.plantilla.nombre}` : abierto.modo === 'boton' ? ' · con botón' : abierto.modo === 'texto' ? ' · texto libre' : ''}
                </dd>
              </div>
              <div>
                <dt>Intentos</dt>
                <dd className="numeros">{abierto.intentos ?? 0}</dd>
              </div>
            </dl>
            {abierto.estado === 'fallido' && (
              <Boton icono="refresh" cargando={reintentando === abierto.id} onClick={() => reintentar(abierto).then(() => setHojaAbierta(false))}>
                Reintentar ahora
              </Boton>
            )}
          </div>
        </Hoja>
      )}
    </div>
  );
}
