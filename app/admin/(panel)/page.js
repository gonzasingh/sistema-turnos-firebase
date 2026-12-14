import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, Ban } from "lucide-react";
import { exigirSesion } from "@/lib/sesion";
import { db } from "@/lib/datos";
import { calcularDisponibilidad } from "@/lib/agenda";
import { hoy, enZona, sumarDias, partes, diaLargo, capital } from "@/lib/fechas";
import EnVivo from "@/componentes/panel/EnVivo";
import SaltoFecha from "@/componentes/panel/SaltoFecha";
import DetalleTurno from "@/componentes/panel/DetalleTurno";
import { Insignia, esNuevo } from "@/componentes/panel/Insignia";

export const metadata = { title: "Agenda" };

export default async function Agenda({ searchParams }) {
  const negocio = await exigirSesion();
  const sp = await searchParams;
  const tz = negocio.zonaHoraria;
  const hoyIso = hoy(tz);
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(sp.fecha || "") ? sp.fecha : hoyIso;
  const con = typeof sp.con === "string" ? sp.con : "";
  const desde = enZona(fecha, "00:00", tz);
  const hasta = enZona(sumarDias(fecha, 1), "00:00", tz);

  const [profesionales, turnosDia, horarios, bloqueos] = await Promise.all([
    db.profesionales(negocio.slug),
    db.turnos(negocio.slug, { desde, hasta }),
    db.horarios(negocio.slug),
    db.bloqueos(negocio.slug, { desde }),
  ]);
  const filtrado = profesionales.find((p) => p.id === con);
  const visibles = turnosDia.filter((t) => !filtrado || t.profesional_id === filtrado.id);
  const bloqueosDia = bloqueos.filter(
    (b) => new Date(b.desde) < hasta && new Date(b.hasta) > desde && (!b.profesional_id || !filtrado || b.profesional_id === filtrado.id)
  );

  let libres = [];
  if (filtrado) {
    const [dia] = calcularDisponibilidad({
      config: { ...negocio, reservas: { ...negocio.reservas, anticipacion: 0 } },
      profesionales: [filtrado],
      horarios,
      ocupados: turnosDia.filter((t) => t.estado !== "cancelado"),
      bloqueos,
      duracion: negocio.reservas.paso,
      desdeIso: fecha,
      dias: 1,
    });
    libres = dia.slots;
  }

  const filas = [
    ...visibles.map((t) => ({ tipo: "turno", inicio: t.inicio, turno: t })),
    ...libres.map((s) => ({ tipo: "libre", inicio: s.inicio, hora: s.hora })),
    ...bloqueosDia.map((b) => ({ tipo: "bloqueo", inicio: new Date(Math.max(new Date(b.desde), desde)).toISOString(), bloqueo: b })),
  ].sort((a, b) => a.inicio.localeCompare(b.inicio));

  const activos = visibles.filter((t) => t.estado !== "cancelado");
  const cancelados = visibles.length - activos.length;
  const seleccionado = sp.turno ? await db.turno(negocio.slug, String(sp.turno)) : null;
  const recordatoriosTurno = seleccionado ? await db.recordatorios(negocio.slug, { turnoId: seleccionado.id }) : [];

  const enlace = (cambios) => {
    const q = new URLSearchParams({ fecha, ...(con ? { con } : {}), ...cambios });
    for (const [k, v] of [...q.entries()]) if (!v) q.delete(k);
    return `/admin?${q}`;
  };
  const relativo = fecha === hoyIso ? "Hoy" : fecha === sumarDias(hoyIso, 1) ? "Mañana" : fecha === sumarDias(hoyIso, -1) ? "Ayer" : null;

  return (
    <>
      <header className="cabecera">
        <div>
          <h1>{capital(diaLargo(fecha))}</h1>
          <p>
            {relativo ? `${relativo} · ` : ""}
            {activos.length} {activos.length === 1 ? "turno" : "turnos"}
            {filtrado ? ` · ${libres.length} ${libres.length === 1 ? "libre" : "libres"}` : ""}
            {cancelados ? ` · ${cancelados} ${cancelados === 1 ? "cancelado" : "cancelados"}` : ""}
          </p>
        </div>
        <div className="cabecera-acciones">
          <EnVivo />
          <nav className="navegador-dia" aria-label="Cambiar día">
            <Link className="boton boton-icono" href={enlace({ fecha: sumarDias(fecha, -1), turno: "" })} aria-label="Día anterior" scroll={false}>
              <ChevronLeft className="icono" aria-hidden="true" />
            </Link>
            <Link className="boton" href={enlace({ fecha: hoyIso, turno: "" })} aria-current={fecha === hoyIso ? "date" : undefined} scroll={false}>
              Hoy
            </Link>
            <Link className="boton boton-icono" href={enlace({ fecha: sumarDias(fecha, 1), turno: "" })} aria-label="Día siguiente" scroll={false}>
              <ChevronRight className="icono" aria-hidden="true" />
            </Link>
            <SaltoFecha fecha={fecha} con={con} />
          </nav>
          <Link className="boton boton-primario" href={`/admin/turnos/nuevo?fecha=${fecha}${filtrado ? `&profesional=${filtrado.id}` : ""}`}>
            <Plus className="icono" aria-hidden="true" />
            Nuevo turno
          </Link>
        </div>
      </header>

      {profesionales.length > 1 && (
        <nav className="filtros" aria-label={`Filtrar por ${negocio.textos.profesional}`}>
          <Link href={enlace({ con: "", turno: "" })} aria-current={!filtrado ? "true" : undefined} scroll={false}>
            Todos <span className="contador">{turnosDia.filter((t) => t.estado !== "cancelado").length}</span>
          </Link>
          {profesionales.map((p) => (
            <Link key={p.id} href={enlace({ con: p.id, turno: "" })} aria-current={filtrado?.id === p.id ? "true" : undefined} scroll={false}>
              {p.nombre}{" "}
              <span className="contador">{turnosDia.filter((t) => t.profesional_id === p.id && t.estado !== "cancelado").length}</span>
            </Link>
          ))}
        </nav>
      )}

      <div className={`agenda ${seleccionado ? "con-detalle" : ""}`}>
        <div>
          {filas.length === 0 ? (
            <div className="vacio">
              <strong>Sin turnos para este día</strong>
              <p>{filtrado ? `${filtrado.nombre} no atiende este día o no tiene horarios cargados.` : "Elegí una persona del equipo para ver los horarios libres."}</p>
            </div>
          ) : (
            <ul className="lista-turnos">
              {filas.map((f) => {
                if (f.tipo === "libre") {
                  return (
                    <li key={`l-${f.inicio}`}>
                      <Link className="fila fila-libre" href={`/admin/turnos/nuevo?fecha=${fecha}&hora=${f.hora}&profesional=${filtrado.id}`}>
                        <span className="fila-hora">{f.hora}</span>
                        <span className="fila-titulo">Libre</span>
                        <span className="fila-lado">Cargar turno</span>
                      </Link>
                    </li>
                  );
                }
                if (f.tipo === "bloqueo") {
                  const b = f.bloqueo;
                  const quien = profesionales.find((p) => p.id === b.profesional_id);
                  return (
                    <li key={`b-${b.id}`}>
                      <div className="fila fila-bloqueo">
                        <span className="fila-hora">{partes(f.inicio, tz).hora}</span>
                        <span className="fila-cuerpo">
                          <span className="fila-titulo">{b.motivo || "Bloqueado"}</span>
                          <span className="fila-sub">
                            {quien ? quien.nombre : "Todo el negocio"} · hasta {partes(b.hasta, tz).iso === fecha ? partes(b.hasta, tz).hora : capital(diaLargo(partes(b.hasta, tz).iso))}
                          </span>
                        </span>
                        <Ban className="icono" aria-hidden="true" style={{ color: "var(--texto-3)" }} />
                      </div>
                    </li>
                  );
                }
                const t = f.turno;
                const p = partes(t.inicio, tz);
                return (
                  <li key={t.id}>
                    <Link
                      className={`fila fila-${t.estado}`}
                      href={enlace({ turno: t.id })}
                      aria-current={seleccionado?.id === t.id ? "true" : undefined}
                      scroll={false}
                    >
                      <span className="fila-hora">
                        {p.hora}
                        <small>{partes(t.fin, tz).hora}</small>
                      </span>
                      <span className="fila-cuerpo">
                        <span className="fila-titulo">{t.cliente?.nombre}</span>
                        <span className="fila-sub">
                          {t.servicio?.nombre}
                          {t.detalle ? ` · ${t.detalle}` : ""}
                        </span>
                      </span>
                      <span className="fila-quien">{t.profesional?.nombre}</span>
                      <span className="fila-lado">
                        {esNuevo(t) && <Insignia estado="nuevo" />}
                        <Insignia estado={t.estado} />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {seleccionado && (
          <>
            <Link href={enlace({ turno: "" })} className="velo" aria-label="Cerrar detalle" scroll={false} />
            <DetalleTurno
              turno={seleccionado}
              negocio={negocio}
              profesionales={profesionales}
              recordatorios={recordatoriosTurno}
              cerrar={enlace({ turno: "" })}
            />
          </>
        )}
      </div>
    </>
  );
}
