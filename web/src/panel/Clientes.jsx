import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Avatar, Boton, Campo, Girador, Hoja, Icono, Vacio, useAvisos } from '../ui/index.jsx';
import { Encabezado, EstadoTurno, Seccion } from './comun.jsx';
import { aHora, fechaCorta } from '../../../compartido/fechas.js';
import { linkWhatsApp, telefonoLegible } from '../../../compartido/telefono.js';

const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function FichaCliente({ cliente, abierta, negocio, alCerrar }) {
  const avisar = useAvisos();
  const [turnos, setTurnos] = useState(null);
  const [notas, setNotas] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!cliente || !abierta) return;
    setTurnos(null);
    setNotas(cliente.notas ?? '');
    datos.turnosDeCliente(negocio.id, cliente.telefono).then(setTurnos).catch(() => setTurnos([]));
  }, [cliente?.telefono, abierta]);

  if (!cliente) return null;

  const asistio = turnos?.filter((t) => t.estado === 'completado').length ?? 0;
  const ausente = turnos?.filter((t) => t.estado === 'ausente').length ?? 0;
  const cancelo = turnos?.filter((t) => t.estado === 'cancelado').length ?? 0;

  const guardarNotas = async () => {
    setGuardando(true);
    try {
      await datos.guardarNotas(negocio.id, cliente.telefono, notas.trim());
      avisar('Notas guardadas', { icono: 'check_circle' });
    } catch (e) {
      avisar(mensajeDeError(e), { tono: 'error' });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Hoja abierta={abierta} alCerrar={alCerrar} titulo={cliente.nombre} subtitulo={telefonoLegible(cliente.telefono)}>
      <div className="ficha">
        <div className="ficha-contacto">
          <Boton como="a" variante="tonal" icono="chat" href={linkWhatsApp(cliente.telefono)} target="_blank" rel="noreferrer">
            WhatsApp
          </Boton>
          <Boton como="a" variante="borde" icono="call" href={`tel:+${cliente.telefono}`}>
            Llamar
          </Boton>
        </div>

        {cliente.extra && (
          <p className="t-cuerpo">
            <span className="apagado">{negocio.campoExtra?.etiqueta ?? 'Dato'}: </span>
            {cliente.extra}
          </p>
        )}

        <div className="cifras numeros">
          <div>
            <span className="cifra">{turnos ? turnos.length : '–'}</span>
            <span className="t-chico apagado">turnos</span>
          </div>
          <div>
            <span className="cifra">{turnos ? asistio : '–'}</span>
            <span className="t-chico apagado">asistió</span>
          </div>
          <div>
            <span className={`cifra ${ausente ? 'cifra-alerta' : ''}`}>{turnos ? ausente : '–'}</span>
            <span className="t-chico apagado">no vino</span>
          </div>
          <div>
            <span className="cifra">{turnos ? cancelo : '–'}</span>
            <span className="t-chico apagado">canceló</span>
          </div>
        </div>

        <Seccion titulo="Notas">
          <div className="formulario">
            <Campo como="textarea" etiqueta="Notas internas" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={1000} />
            {notas !== (cliente.notas ?? '') && (
              <Boton variante="tonal" cargando={guardando} onClick={guardarNotas}>
                Guardar notas
              </Boton>
            )}
          </div>
        </Seccion>

        <Seccion titulo="Historial">
          {!turnos ? (
            <div className="pantalla-centro chica">
              <Girador />
            </div>
          ) : turnos.length === 0 ? (
            <p className="t-cuerpo apagado">Sin turnos todavía.</p>
          ) : (
            <ul className="lista-grupo">
              {turnos.map((t) => (
                <li key={t.id} className="fila">
                  <span className="fila-texto">
                    <span className="t-titulo numeros capitalizar">
                      {fechaCorta(t.fecha)} · {aHora(t.hora)}
                    </span>
                    <span className="t-chico apagado">
                      {t.servicioNombre} · {t.personaNombre}
                    </span>
                  </span>
                  <EstadoTurno estado={t.estado} />
                </li>
              ))}
            </ul>
          )}
        </Seccion>
      </div>
    </Hoja>
  );
}

export default function Clientes() {
  const { negocio } = useOutletContext();
  const voc = negocio.voc;
  const [clientes, setClientes] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [elegido, setElegido] = useState(null);
  const [abierta, setAbierta] = useState(false);

  useEffect(() => datos.escucharClientes(negocio.id, setClientes), [negocio.id]);

  const filtrados = useMemo(() => {
    if (!clientes) return null;
    const q = sinTildes(busqueda.trim());
    if (!q) return clientes;
    const digitos = q.replace(/\D/g, '');
    return clientes.filter((c) => sinTildes(c.nombre).includes(q) || (digitos.length >= 3 && c.telefono.includes(digitos)) || sinTildes(c.extra).includes(q));
  }, [clientes, busqueda]);

  return (
    <div className="pagina">
      <Encabezado titulo={voc.clientes} detalle={clientes ? `${clientes.length} en total` : null} />
      <div className="buscador">
        <Campo etiqueta={`Buscar por nombre, teléfono${negocio.campoExtra ? ` o ${negocio.campoExtra.etiqueta.toLowerCase()}` : ''}`} icono="search" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      </div>
      {!filtrados ? (
        <div className="lista-esqueleto">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="esqueleto" style={{ height: 64 }} />
          ))}
        </div>
      ) : filtrados.length === 0 ? (
        <Vacio icono="group" titulo={busqueda ? 'No hay coincidencias' : `Todavía no hay ${voc.clientes.toLowerCase()}`}>
          {busqueda ? 'Probá con otra parte del nombre o del número.' : 'Se agregan solos cuando alguien reserva.'}
        </Vacio>
      ) : (
        <ul className="lista-grupo">
          {filtrados.map((c) => (
            <li key={c.telefono}>
              <button
                type="button"
                className="fila"
                onClick={() => {
                  setElegido(c);
                  setAbierta(true);
                }}
              >
                <Avatar nombre={c.nombre} />
                <span className="fila-texto">
                  <span className="t-titulo">{c.nombre}</span>
                  <span className="t-chico apagado numeros">
                    {telefonoLegible(c.telefono)}
                    {c.extra ? ` · ${c.extra}` : ''}
                  </span>
                </span>
                <span className="fila-fin t-chico numeros">
                  <span className="solo-ancho">
                    {c.turnos} {c.turnos === 1 ? 'turno' : 'turnos'} · último {fechaCorta(c.ultimoTurno)}
                  </span>
                  <Icono n="chevron_right" tam={20} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <FichaCliente cliente={elegido} abierta={abierta} negocio={negocio} alCerrar={() => setAbierta(false)} />
    </div>
  );
}
