import { useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { Avatar, Boton, Icono, Vacio } from '../ui/index.jsx';
import { pesosCorto, plural, porciento } from '../formato.js';
import { linkPublico } from '../ejemplo.js';
import { Encabezado, Tarjeta } from './comun.jsx';
import { Columnas, Medidor } from './Graficos.jsx';
import Compartir from './Compartir.jsx';
import NuevoTurno from './NuevoTurno.jsx';
import Transferencias from './Transferencias.jsx';
import { AvisoPlan, UsoDelMes } from './Plan.jsx';
import { aHora, fechaCorta, fechaLarga, fechaRelativa, inicioSemana, sumarDias } from '../../../compartido/fechas.js';
import { armarMensaje, saleAviso, linkMapa, linkReservas, linkTurno } from '../../../compartido/mensajes.js';
import { variantes } from '../../../compartido/opciones.js';
import { ingresosEsperados, minutosAbiertos, ocupacion } from '../../../compartido/reportes.js';
import { linkWhatsApp } from '../../../compartido/telefono.js';

function Pendientes({ negocio, catalogo, base }) {
  const pasos = [
    { listo: catalogo.servicios.flatMap(variantes).some((s) => s.precio), texto: `Revisá tus ${negocio.voc.servicios.toLowerCase()} y poné los precios`, ruta: 'servicios', icono: negocio.voc.icono },
    { listo: catalogo.equipo.length > 0, texto: 'Sumá a quienes atienden', ruta: 'equipo', icono: 'person_add' },
    { listo: Boolean(negocio.logo || negocio.logoSvg), texto: 'Subí tu logo', ruta: 'negocio', icono: 'image' },
    { listo: Boolean(negocio.direccion), texto: 'Agregá la dirección', ruta: 'negocio', icono: 'location_on' },
    { listo: Boolean(negocio.whatsapp?.numero), texto: 'Poné tu WhatsApp de contacto', ruta: 'negocio', icono: 'call' }
  ];
  const faltan = pasos.filter((p) => !p.listo);
  if (!faltan.length) return null;
  return (
    <Tarjeta titulo="Para dejarlo listo" accion={<span className="t-chico apagado numeros">{pasos.length - faltan.length} de {pasos.length}</span>}>
      <Medidor valor={(pasos.length - faltan.length) / pasos.length} etiqueta="Configuración completa" />
      <ul className="enlaces-lista">
        {faltan.map((p) => (
          <li key={p.texto}>
            <Link to={`${base}/${p.ruta}`} className="fila-enlace">
              <Icono n={p.icono} tam={22} />
              <span>{p.texto}</span>
              <Icono n="chevron_right" tam={20} />
            </Link>
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}

function RecordarAMano({ negocio, turnos, ahora }) {
  const lista = turnos.filter((t) => t.fecha === sumarDias(ahora.fecha, 1) && t.estado === 'confirmado');
  if (saleAviso(negocio, 'recordatorio24')) return null;
  const origen = linkPublico('').replace(/\/$/, '');
  const mensaje = (t) =>
    armarMensaje('recordatorio24', { negocio, turno: t, link: linkTurno(origen, negocio.id, t.id, t.token), linkReservas: linkReservas(origen, negocio.id), linkMapa: linkMapa(origen, negocio.id), hoy: ahora.fecha }).texto;
  return (
    <Tarjeta titulo="Recordatorios de mañana" accion={<span className="t-chico apagado">A mano, desde tu WhatsApp</span>}>
      {lista.length === 0 ? (
        <p className="t-cuerpo apagado">Mañana no hay turnos para recordar.</p>
      ) : (
        <ul className="enlaces-lista">
          {lista.map((t) => (
            <li key={t.id} className="fila-recordar">
              <span className="fila-texto">
                <span className="t-titulo">{t.cliente.nombre}</span>
                <span className="t-chico apagado numeros">
                  {aHora(t.hora)} · {t.servicioNombre}
                </span>
              </span>
              <Boton
                como="a"
                tam="c"
                variante={t.recordado ? 'plano' : 'tonal'}
                icono={t.recordado ? 'check' : 'send'}
                href={linkWhatsApp(t.clienteId, mensaje(t))}
                target="_blank"
                rel="noreferrer"
                onClick={() => !t.recordado && datos.marcarRecordado(negocio.id, t.id).catch(() => {})}
              >
                {t.recordado ? 'Enviado' : 'Recordar'}
              </Boton>
            </li>
          ))}
        </ul>
      )}
    </Tarjeta>
  );
}

export default function Inicio() {
  const { negocio, catalogo, proximos, mensajes, transferencias, ahora, base } = useOutletContext();
  const [compartir, setCompartir] = useState(false);
  const [nuevo, setNuevo] = useState(null);
  const hoy = ahora.fecha;
  const vigentes = useMemo(() => proximos.filter((t) => t.estado !== 'cancelado'), [proximos]);
  const deHoy = vigentes.filter((t) => t.fecha === hoy);
  const faltan = deHoy.filter((t) => t.estado === 'confirmado' && t.hora + t.duracion > ahora.min);
  const siguientes = vigentes.filter((t) => t.estado === 'confirmado' && (t.fecha > hoy || (t.fecha === hoy && t.hora + t.duracion > ahora.min)));
  const proximo = siguientes[0];
  const lunes = inicioSemana(hoy);
  const semana = vigentes.filter((t) => t.fecha >= lunes && t.fecha <= sumarDias(lunes, 6));
  const sinMarcar = vigentes.filter((t) => t.estado === 'confirmado' && (t.fecha < hoy || (t.fecha === hoy && t.hora + t.duracion <= ahora.min)));
  const ocupado = useMemo(() => ocupacion(proximos, catalogo.equipo, catalogo.bloqueos, hoy, hoy), [proximos, catalogo, hoy]);
  const abre = useMemo(() => minutosAbiertos(catalogo.equipo, catalogo.bloqueos, hoy, hoy) > 0, [catalogo, hoy]);
  const dias = Array.from({ length: 7 }, (_, i) => {
    const fecha = sumarDias(hoy, i);
    const suyos = vigentes.filter((t) => t.fecha === fecha);
    const esperado = ingresosEsperados(proximos, fecha, fecha, negocio.zonaHoraria);
    return { clave: fecha, etiqueta: fechaLarga(fecha), corta: i === 0 ? 'hoy' : fechaCorta(fecha).slice(0, 3), valor: suyos.length, detalle: esperado ? `${pesosCorto(esperado)} esperados` : null };
  });
  const fallidos = mensajes.filter((m) => m.estado === 'fallido').length;
  const saludo = ahora.min < 12 * 60 ? 'Buen día' : ahora.min < 20 * 60 ? 'Buenas tardes' : 'Buenas noches';
  const conPrecios = catalogo.servicios.flatMap(variantes).some((s) => s.precio);

  return (
    <div className="pagina">
      <Encabezado titulo={saludo} detalle={fechaLarga(hoy).replace(/^./, (l) => l.toUpperCase())}>
        <Boton variante="tonal" icono="share" onClick={() => setCompartir(true)}>
          Compartir link
        </Boton>
        <Boton icono="add" onClick={() => setNuevo({ fecha: hoy })}>
          Nuevo turno
        </Boton>
      </Encabezado>
      <AvisoPlan negocio={negocio} />
      <UsoDelMes negocio={negocio} hoy={ahora.fecha} />
      <Transferencias negocio={negocio} lista={transferencias} />

      <div className="tablero">
        <section className="tarjeta tarjeta-hoy">
          <div>
            <p className="t-titulo">Turnos de hoy</p>
            <p className="cifra-enorme">{deHoy.length}</p>
            <p className="t-cuerpo">{deHoy.length === 0 ? 'Sin turnos para hoy' : faltan.length ? `${plural(faltan.length, 'falta atender', 'faltan atender')}` : 'Ya atendiste a todos'}</p>
          </div>
          {proximo && (
            <Link to={`${base}/agenda?fecha=${proximo.fecha}&turno=${proximo.id}`} className="proximo">
              <span className="t-chico">Sigue {proximo.fecha === hoy ? '' : fechaRelativa(proximo.fecha, hoy)}</span>
              <span className="proximo-hora numeros">{aHora(proximo.hora)}</span>
              <span className="t-titulo">{proximo.cliente.nombre}</span>
              <span className="t-chico">
                {proximo.servicioNombre} con {proximo.personaNombre}
              </span>
            </Link>
          )}
        </section>

        <Tarjeta className="tarjeta-cifra" titulo="Esta semana">
          <p className="cifra-grande">{semana.length}</p>
          <p className="t-chico apagado">{plural(semana.filter((t) => t.estado === 'confirmado').length, 'turno por venir', 'turnos por venir')}</p>
        </Tarjeta>
        <Tarjeta className="tarjeta-cifra" titulo="Ingresos de la semana">
          {conPrecios ? (
            <>
              <p className="cifra-grande">{pesosCorto(ingresosEsperados(proximos, lunes, sumarDias(lunes, 6), negocio.zonaHoraria))}</p>
              <p className="t-chico apagado">Cobrado y por cobrar</p>
            </>
          ) : (
            <p className="t-chico apagado">
              Cargá los precios en <Link to={`${base}/servicios`}>{negocio.voc.servicios}</Link> para verlos acá.
            </p>
          )}
        </Tarjeta>
        <Tarjeta className="tarjeta-cifra" titulo="Agenda de hoy">
          {abre ? (
            <>
              <p className="cifra-grande">{porciento(ocupado)}</p>
              <Medidor valor={ocupado} etiqueta="Ocupación de hoy" />
              <p className="t-chico apagado">del horario ocupado</p>
            </>
          ) : (
            <p className="t-cuerpo apagado">Hoy no se atiende.</p>
          )}
        </Tarjeta>
      </div>

      {(fallidos > 0 || sinMarcar.length > 0) && (
        <ul className="lista-grupo">
          {sinMarcar.length > 0 && (
            <li>
              <Link to={`${base}/caja`} className="fila fila-enlace">
                <Icono n="task_alt" tam={24} />
                <span>{plural(sinMarcar.length, 'turno ya pasó y no marcaste', 'turnos ya pasaron y no marcaste')} si vinieron</span>
                <Icono n="chevron_right" tam={20} />
              </Link>
            </li>
          )}
          {fallidos > 0 && (
            <li>
              <Link to={`${base}/mensajes`} className="fila fila-enlace">
                <Icono n="error" tam={24} className="texto-error" />
                <span>{plural(fallidos, 'mensaje de WhatsApp no salió', 'mensajes de WhatsApp no salieron')}</span>
                <Icono n="chevron_right" tam={20} />
              </Link>
            </li>
          )}
        </ul>
      )}

      <div className="dos-tercios">
        <Tarjeta titulo="Lo que sigue" accion={<Boton como={Link} to={`${base}/agenda`} variante="plano" tam="c" iconoFin="arrow_forward">Ver agenda</Boton>}>
          {siguientes.length === 0 ? (
            <Vacio icono="event_available" titulo="No hay turnos por delante" accion={<Boton variante="tonal" icono="share" onClick={() => setCompartir(true)}>Compartir mi link</Boton>}>
              Compartí tu link para que empiecen a reservar.
            </Vacio>
          ) : (
            <ul className="enlaces-lista">
              {siguientes.slice(0, 6).map((t) => (
                <li key={t.id}>
                  <Link to={`${base}/agenda?fecha=${t.fecha}&turno=${t.id}`} className="fila-turno">
                    <Avatar nombre={t.cliente.nombre} tam={40} />
                    <span className="fila-texto">
                      <span className="t-titulo">
                        {t.cliente.nombre}
                        {!t.visto && <span className="insignia insignia-nuevo con-margen">Nuevo</span>}
                      </span>
                      <span className="t-chico apagado">
                        {t.servicioNombre} con {t.personaNombre}
                      </span>
                    </span>
                    <span className="fila-turno-cuando numeros">
                      <span className="t-titulo">{aHora(t.hora)}</span>
                      <span className="t-chico apagado">{t.fecha === hoy ? 'hoy' : fechaCorta(t.fecha)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
        <div className="columna-lado">
          <Tarjeta titulo="Próximos 7 días">
            <Columnas titulo="Turnos por día en los próximos 7 días" datos={dias} destacada={hoy} alto={132} formato={(n) => (Number.isInteger(n) ? String(n) : '')} />
          </Tarjeta>
          <RecordarAMano negocio={negocio} turnos={vigentes} ahora={ahora} />
          <Pendientes negocio={negocio} catalogo={catalogo} base={base} />
        </div>
      </div>

      <Compartir abierta={compartir} negocio={negocio} alCerrar={() => setCompartir(false)} />
      <NuevoTurno abierta={Boolean(nuevo)} inicial={nuevo} negocio={negocio} catalogo={catalogo} alCerrar={() => setNuevo(null)} />
    </div>
  );
}
