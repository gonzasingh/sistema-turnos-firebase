import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Aviso, Boton, BotonIcono, Campo, Hoja, Icono, Segmentado, Selector, Vacio, useAvisos } from '../ui/index.jsx';
import { pesos, plural } from '../formato.js';
import { Encabezado, Tarjeta } from './comun.jsx';
import { Barras } from './Graficos.jsx';
import Cobrar from './Cobrar.jsx';
import { SoloPro } from './Plan.jsx';
import { permite } from '../../../compartido/planes.js';
import { aHora, fechaCorta, fechaLarga, inicioSemana, sumarDias } from '../../../compartido/fechas.js';
import { faltaCobrar, pagadoDe, pagoCompleto } from '../../../compartido/cobros.js';
import { MEDIOS_PAGO } from '../../../compartido/negocio.js';
import { caja } from '../../../compartido/reportes.js';

const ICONOS = { efectivo: 'payments', transferencia: 'account_balance', mercadopago: 'qr_code_2', tarjeta: 'credit_card' };

function rangoDe(periodo, fecha) {
  if (periodo === 'dia') return [fecha, fecha];
  if (periodo === 'semana') return [inicioSemana(fecha), sumarDias(inicioSemana(fecha), 6)];
  const [a, m] = fecha.split('-').map(Number);
  return [`${fecha.slice(0, 7)}-01`, new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)];
}

function mover(periodo, fecha, n) {
  if (periodo === 'dia') return sumarDias(fecha, n);
  if (periodo === 'semana') return sumarDias(fecha, n * 7);
  const [a, m] = fecha.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 10);
}

function NuevoMovimiento({ tipo, abierta, negocio, fecha, alCerrar }) {
  const avisar = useAvisos();
  const [form, setForm] = useState({ detalle: '', monto: '', medio: 'efectivo', fecha });
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!abierta) return;
    setForm({ detalle: '', monto: '', medio: 'efectivo', fecha });
    setError(null);
  }, [abierta, fecha]);

  const guardar = async () => {
    const monto = Number(form.monto);
    if (!form.detalle.trim()) return setError('Escribí de qué es');
    if (!(monto > 0)) return setError('Escribí el monto');
    setGuardando(true);
    try {
      await datos.guardarMovimiento(negocio.id, { tipo, detalle: form.detalle.trim(), monto, medio: form.medio, fecha: form.fecha });
      avisar(tipo === 'gasto' ? 'Gasto cargado' : 'Ingreso cargado', { icono: 'check_circle' });
      alCerrar();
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
      titulo={tipo === 'gasto' ? 'Cargar un gasto' : 'Cargar otro ingreso'}
      subtitulo={tipo === 'gasto' ? 'Insumos, alquiler, sueldos' : 'Venta de productos, señas, propinas'}
      acciones={
        <Boton cargando={guardando} onClick={guardar}>
          Guardar
        </Boton>
      }
    >
      <div className="formulario">
        <Campo etiqueta="De qué es" value={form.detalle} onChange={(e) => setForm({ ...form, detalle: e.target.value })} maxLength={80} />
        <div className="dos-columnas">
          <Campo etiqueta="Monto" type="number" inputMode="numeric" min="0" icono="payments" value={form.monto} onChange={(e) => setForm({ ...form, monto: e.target.value })} />
          <Campo etiqueta="Fecha" type="date" value={form.fecha} onChange={(e) => e.target.value && setForm({ ...form, fecha: e.target.value })} />
        </div>
        <Selector etiqueta="Medio" value={form.medio} onChange={(e) => setForm({ ...form, medio: e.target.value })}>
          {Object.entries(MEDIOS_PAGO).map(([id, nombre]) => (
            <option key={id} value={id}>
              {nombre}
            </option>
          ))}
        </Selector>
        {error && <Aviso tono="error">{error}</Aviso>}
      </div>
    </Hoja>
  );
}

function Comisiones({ abierta, negocio, equipo, actuales, alCerrar }) {
  const avisar = useAvisos();
  const [valores, setValores] = useState({});
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    if (abierta) setValores(actuales);
  }, [abierta]);

  const guardar = async () => {
    setGuardando(true);
    try {
      const limpios = Object.fromEntries(Object.entries(valores).map(([id, v]) => [id, Math.min(100, Math.max(0, Number(v) || 0))]).filter(([, v]) => v > 0));
      await datos.guardarComisiones(negocio.id, limpios);
      avisar('Comisiones guardadas', { icono: 'check_circle' });
      alCerrar();
    } catch (e) {
      avisar(mensajeDeError(e), { tono: 'error' });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Hoja
      abierta={abierta}
      alCerrar={alCerrar}
      titulo="Comisiones"
      subtitulo="Qué parte de lo cobrado le corresponde a cada uno. Solo se ve en tu panel."
      acciones={
        <Boton cargando={guardando} onClick={guardar}>
          Guardar
        </Boton>
      }
    >
      <div className="formulario">
        {equipo.map((p) => (
          <Campo key={p.id} etiqueta={`${p.nombre} (%)`} type="number" inputMode="numeric" min="0" max="100" icono="percent" value={valores[p.id] ?? ''} onChange={(e) => setValores({ ...valores, [p.id]: e.target.value })} />
        ))}
      </div>
    </Hoja>
  );
}

export default function Caja() {
  const { negocio } = useOutletContext();
  if (permite(negocio, 'caja')) return <CajaCompleta />;
  return (
    <div className="pagina">
      <Encabezado titulo="Caja" detalle="Lo que cobraste, lo que gastaste y lo que queda" />
      <SoloPro negocio={negocio} icono="point_of_sale" titulo="Caja">
        Cobros por medio de pago, gastos, lo que queda en caja por día, semana o mes, y la comisión de cada profesional.
      </SoloPro>
    </div>
  );
}

function CajaCompleta() {
  const { negocio, catalogo, ahora } = useOutletContext();
  const avisar = useAvisos();
  const [periodo, setPeriodo] = useState('dia');
  const [fecha, setFecha] = useState(ahora.fecha);
  const [turnos, setTurnos] = useState([]);
  const [movimientos, setMovimientos] = useState([]);
  const [comisiones, setComisiones] = useState({});
  const [nuevo, setNuevo] = useState(null);
  const [tipo, setTipo] = useState('gasto');
  const [cobrando, setCobrando] = useState(null);
  const [verComisiones, setVerComisiones] = useState(false);
  const [error, setError] = useState(null);
  const [desde, hasta] = rangoDe(periodo, fecha);
  const fallo = (e) => setError(mensajeDeError(e));

  useEffect(() => datos.escucharTurnos(negocio.id, desde, hasta, setTurnos, fallo), [negocio.id, desde, hasta]);
  useEffect(() => datos.escucharCaja(negocio.id, desde, hasta, setMovimientos, fallo), [negocio.id, desde, hasta]);
  useEffect(() => datos.escucharComisiones(negocio.id, setComisiones, () => {}), [negocio.id]);

  const conComisiones = permite(negocio, 'comisiones');
  const r = useMemo(() => caja(turnos, movimientos, conComisiones ? comisiones : {}), [turnos, movimientos, comisiones, conComisiones]);
  const pasado = (t) => t.fecha < ahora.fecha || (t.fecha === ahora.fecha && t.hora <= ahora.min);
  const sinCobrar = turnos.filter((t) => !t.pago && !pagoCompleto(t) && (t.estado === 'completado' || (t.estado === 'confirmado' && pasado(t))));
  const filas = [
    ...turnos.filter((t) => t.pago).map((t) => ({ id: t.id, turno: t, tipo: 'ingreso', titulo: t.cliente.nombre, detalle: `${t.servicioNombre} con ${t.personaNombre}`, fecha: t.fecha, hora: t.hora, medio: t.pago.medio, monto: t.pago.monto })),
    // La seña entra sola por Mercado Pago: se ve, pero no se quita desde acá.
    ...turnos
      .filter((t) => pagadoDe(t) > 0)
      .map((t) => ({ id: `${t.id}-sena`, sena: true, tipo: 'ingreso', titulo: t.cliente.nombre, detalle: `${t.adelanto.tipo === 'total' ? 'Pago online' : 'Seña'} · ${t.servicioNombre}`, fecha: t.fecha, hora: t.hora - 0.5, medio: 'mercadopago', monto: pagadoDe(t) })),
    ...movimientos.map((m) => ({ ...m, titulo: m.detalle, detalle: m.tipo === 'gasto' ? 'Gasto' : 'Otro ingreso', hora: 1440 }))
  ].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.hora - a.hora);

  const titulo =
    periodo === 'dia' ? (fecha === ahora.fecha ? 'Hoy' : fechaLarga(fecha)) : periodo === 'semana' ? `${fechaCorta(desde)} al ${fechaCorta(hasta)}` : new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${desde}T12:00:00Z`));

  const abrir = (t) => {
    setTipo(t);
    setNuevo(true);
  };

  const noVino = async (t) => {
    try {
      await datos.cambiarEstado(negocio.id, t.id, 'ausente');
      avisar('Marcado como que no vino');
    } catch (e) {
      avisar(mensajeDeError(e), { tono: 'error' });
    }
  };

  const quitar = async (f) => {
    try {
      if (f.turno) await datos.quitarCobro(negocio.id, f.id);
      else await datos.borrarMovimiento(negocio.id, f.id);
      avisar('Quitado de la caja', {
        accion: {
          texto: 'Deshacer',
          hacer: () => (f.turno ? datos.cobrar(negocio.id, f.id, { medio: f.medio, monto: f.monto }) : datos.guardarMovimiento(negocio.id, { tipo: f.tipo, detalle: f.titulo, monto: f.monto, medio: f.medio, fecha: f.fecha }))
        }
      });
    } catch (e) {
      avisar(mensajeDeError(e), { tono: 'error' });
    }
  };

  return (
    <div className="pagina">
      <Encabezado titulo="Caja" detalle="Lo que cobraste, lo que gastaste y lo que queda">
        <Boton variante="tonal" icono="remove" onClick={() => abrir('gasto')}>
          Gasto
        </Boton>
        <Boton variante="tonal" icono="add" onClick={() => abrir('ingreso')}>
          Otro ingreso
        </Boton>
      </Encabezado>

      <div className="barra-periodo">
        <Segmentado
          etiqueta="Período"
          valor={periodo}
          alCambiar={setPeriodo}
          opciones={[
            { valor: 'dia', texto: 'Día' },
            { valor: 'semana', texto: 'Semana' },
            { valor: 'mes', texto: 'Mes' }
          ]}
        />
        <div className="agenda-nav">
          <BotonIcono icono="chevron_left" etiqueta="Anterior" onClick={() => setFecha(mover(periodo, fecha, -1))} />
          <span className="t-titulo capitalizar periodo-titulo">{titulo}</span>
          <BotonIcono icono="chevron_right" etiqueta="Siguiente" onClick={() => setFecha(mover(periodo, fecha, 1))} />
        </div>
      </div>

      {error && <Aviso tono="error">{error}</Aviso>}

      <section className="tarjeta caja-resumen">
        <div>
          <p className="t-titulo">Quedan en caja</p>
          <p className="cifra-enorme">{pesos(r.saldo)}</p>
        </div>
        <dl className="caja-cuentas numeros">
          <div>
            <dt>Entró</dt>
            <dd>{pesos(r.ingresos)}</dd>
          </div>
          <div>
            <dt>Salió</dt>
            <dd>{pesos(r.egresos)}</dd>
          </div>
        </dl>
      </section>

      {sinCobrar.length > 0 && (
        <Tarjeta titulo="Sin cobrar" accion={<span className="t-chico apagado">{plural(sinCobrar.length, 'turno', 'turnos')}</span>}>
          <ul className="enlaces-lista">
            {sinCobrar.slice(0, 12).map((t) => (
              <li key={t.id} className="fila-cobrar">
                <span className="fila-texto">
                  <span className="t-titulo">{t.cliente.nombre}</span>
                  <span className="t-chico apagado numeros">
                    {periodo === 'dia' ? aHora(t.hora) : `${fechaCorta(t.fecha)} ${aHora(t.hora)}`} · {t.servicioNombre}
                    {t.precio ? ` · ${pagadoDe(t) ? `falta ${pesos(faltaCobrar(t))}` : pesos(t.precio)}` : ''}
                  </span>
                </span>
                {t.estado === 'confirmado' && (
                  <Boton variante="plano" tam="c" onClick={() => noVino(t)}>
                    No vino
                  </Boton>
                )}
                <Boton variante="tonal" tam="c" icono="payments" onClick={() => setCobrando(t)}>
                  Cobrar
                </Boton>
              </li>
            ))}
          </ul>
          {sinCobrar.length > 12 && <p className="t-chico apagado">Y {sinCobrar.length - 12} más. Elegí un día para verlos todos.</p>}
        </Tarjeta>
      )}

      <div className="dos-tercios">
        <Tarjeta titulo="Movimientos">
          {filas.length === 0 ? (
            <Vacio icono="receipt_long" titulo="Sin movimientos">
              Cuando cobres un turno o cargues un gasto aparece acá.
            </Vacio>
          ) : (
            <ul className="enlaces-lista">
              {filas.map((f) => (
                <li key={f.id} className="fila-cobrar">
                  <span className="icono-redondo">
                    <Icono n={f.tipo === 'gasto' ? 'receipt_long' : ICONOS[f.medio] ?? 'payments'} tam={22} />
                  </span>
                  <span className="fila-texto">
                    <span className="t-titulo">{f.titulo}</span>
                    <span className="t-chico apagado numeros">
                      {periodo === 'dia' ? '' : `${fechaCorta(f.fecha)} · `}
                      {f.detalle} · {MEDIOS_PAGO[f.medio]}
                    </span>
                  </span>
                  <span className="t-titulo numeros">{f.tipo === 'gasto' ? `−${pesos(f.monto)}` : pesos(f.monto)}</span>
                  {f.sena ? (
                    <span className="caja-sin-quitar" title="Entró por Mercado Pago">
                      <Icono n="verified" tam={20} />
                    </span>
                  ) : (
                    <BotonIcono icono="close" etiqueta={`Quitar ${f.titulo}`} onClick={() => quitar(f)} />
                  )}
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
        <div className="columna-lado">
          {r.medios.length > 0 && (
            <Tarjeta titulo="Por medio de pago">
              <Barras datos={r.medios.map((m) => ({ clave: m.id, nombre: m.nombre, valor: m.ingresos, detalle: m.egresos ? `salieron ${pesos(m.egresos)}` : null }))} formato={pesos} />
            </Tarjeta>
          )}
          {!conComisiones ? (
            <SoloPro negocio={negocio} icono="percent" titulo="Comisiones">
              Ponés qué parte de lo cobrado le toca a cada uno y la caja te dice cuánto pagarle.
            </SoloPro>
          ) : (
            <Tarjeta
              titulo="Comisiones"
              accion={
                <Boton variante="plano" tam="c" onClick={() => setVerComisiones(true)}>
                  Editar
                </Boton>
              }
            >
              {r.personas.length === 0 ? (
                <p className="t-cuerpo apagado">Cuando haya cobros vas a ver cuánto hizo cada uno.</p>
              ) : (
                <ul className="cuentas-lista numeros">
                  {r.personas.map((p) => (
                    <li key={p.id}>
                      <span>
                        <span className="t-titulo">{p.nombre}</span>
                        <span className="t-chico apagado">cobró {pesos(p.cobrado)}</span>
                      </span>
                      <span className="t-titulo">{p.porcentaje ? `${pesos(p.comision)} (${p.porcentaje}%)` : 'sin comisión'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Tarjeta>
          )}
        </div>
      </div>

      <NuevoMovimiento tipo={tipo} abierta={Boolean(nuevo)} negocio={negocio} fecha={periodo === 'dia' ? fecha : ahora.fecha} alCerrar={() => setNuevo(null)} />
      <Comisiones abierta={verComisiones} negocio={negocio} equipo={catalogo.equipo} actuales={comisiones} alCerrar={() => setVerComisiones(false)} />
      <Cobrar turno={cobrando} negocio={negocio} alCerrar={() => setCobrando(null)} />
    </div>
  );
}
