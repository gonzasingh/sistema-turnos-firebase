import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageCircle, Plus } from "lucide-react";
import { exigirSesion } from "@/lib/sesion";
import { db } from "@/lib/datos";
import { partes, diaCorto, capital } from "@/lib/fechas";
import { mostrarTelefono, enlaceWhatsapp } from "@/lib/telefono";
import { Insignia } from "@/componentes/panel/Insignia";
import FormCliente from "@/componentes/panel/FormCliente";

export const metadata = { title: "Cliente" };

export default async function Cliente({ params }) {
  const negocio = await exigirSesion();
  const { id } = await params;
  const cliente = await db.cliente(negocio.slug, id);
  if (!cliente) notFound();
  const historial = (await db.turnos(negocio.slug, { clienteId: id })).sort((a, b) => b.inicio.localeCompare(a.inicio));
  const tz = negocio.zonaHoraria;
  const contar = (e) => historial.filter((t) => t.estado === e).length;
  const detalles = [...new Set(historial.map((t) => t.detalle).filter(Boolean))];

  return (
    <>
      <header className="cabecera">
        <div>
          <Link href="/admin/clientes" className="boton boton-fantasma boton-chico" style={{ marginLeft: -10, marginBottom: 6 }}>
            <ArrowLeft className="icono" aria-hidden="true" />
            Clientes
          </Link>
          <h1>{cliente.nombre}</h1>
          <p className="mono">{mostrarTelefono(cliente.telefono)}</p>
        </div>
        <div className="cabecera-acciones">
          <a className="boton boton-whatsapp" href={enlaceWhatsapp(cliente.telefono, `Hola ${cliente.nombre.split(" ")[0]}, te escribimos de ${negocio.nombre}.`)} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="icono" aria-hidden="true" />
            WhatsApp
          </a>
          <Link className="boton boton-primario" href={`/admin/turnos/nuevo?cliente=${cliente.id}`}>
            <Plus className="icono" aria-hidden="true" />
            Nuevo turno
          </Link>
        </div>
      </header>

      <dl className="estadisticas">
        <div>
          <dt>Turnos</dt>
          <dd>{historial.length - contar("cancelado")}</dd>
        </div>
        <div>
          <dt>Vino</dt>
          <dd>{contar("completado")}</dd>
        </div>
        <div>
          <dt>No vino</dt>
          <dd>{contar("ausente")}</dd>
        </div>
        <div>
          <dt>Canceló</dt>
          <dd>{contar("cancelado")}</dd>
        </div>
      </dl>

      <div className="dos-columnas">
        <section className="tarjeta">
          <div className="tarjeta-titulo">
            <h2>Historial</h2>
            {detalles.length > 0 && <p>{detalles.join(" · ")}</p>}
          </div>
          {historial.length === 0 ? (
            <p className="apagado">Sin turnos todavía.</p>
          ) : (
            <ul className="lista-turnos">
              {historial.map((t) => {
                const p = partes(t.inicio, tz);
                return (
                  <li key={t.id}>
                    <Link className={`fila fila-${t.estado}`} href={`/admin?fecha=${p.iso}&turno=${t.id}`}>
                      <span className="fila-hora">
                        {p.hora}
                        <small>
                          {capital(diaCorto(p.iso))} {p.dia}/{p.mes}
                        </small>
                      </span>
                      <span className="fila-cuerpo">
                        <span className="fila-titulo">{t.servicio?.nombre}</span>
                        <span className="fila-sub">
                          con {t.profesional?.nombre}
                          {t.detalle ? ` · ${t.detalle}` : ""}
                        </span>
                      </span>
                      <span className="fila-quien">{p.anio}</span>
                      <span className="fila-lado">
                        <Insignia estado={t.estado} />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="tarjeta">
          <div className="tarjeta-titulo">
            <h2>Datos y notas</h2>
          </div>
          <FormCliente cliente={cliente} />
        </section>
      </div>
    </>
  );
}
