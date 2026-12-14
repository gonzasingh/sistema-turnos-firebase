import "../../reserva.css";
import { notFound } from "next/navigation";
import { MapPin, BellRing } from "lucide-react";
import { negocioActual } from "@/lib/negocio";
import { db } from "@/lib/datos";
import { puedeModificar } from "@/lib/reservas";
import { partes, diaLargo, capital, hoy } from "@/lib/fechas";
import { enlaceWhatsapp } from "@/lib/telefono";
import Logo from "@/componentes/Logo";
import GestionTurno from "@/componentes/reserva/GestionTurno";
import Confirmado from "@/componentes/reserva/Confirmado";

export const metadata = { title: "Tu turno", robots: { index: false } };

const avisoAntes = (m) => (m >= 1440 && m % 1440 === 0 ? `${m / 1440 === 1 ? "24 h" : `${m / 1440} días`}` : m >= 60 ? `${Math.round(m / 60)} h` : `${m} min`);

export default async function PaginaTurno({ params, searchParams }) {
  const { codigo } = await params;
  const { nuevo } = await searchParams;
  const negocio = await negocioActual();
  const turno = await db.turnoPorCodigo(negocio.slug, codigo);
  if (!turno) notFound();

  const tz = negocio.zonaHoraria;
  const p = partes(turno.inicio, tz);
  const pasado = new Date(turno.fin) < new Date();
  const editable = puedeModificar(negocio, turno);
  const profesionales = await db.profesionales(negocio.slug);
  const recordatorios = negocio.reservas.recordatorios.filter((m) => new Date(turno.inicio) - m * 60000 > Date.now());
  const whatsapp = negocio.whatsapp
    ? enlaceWhatsapp(negocio.whatsapp, `Hola, tengo un turno el ${diaLargo(p.iso)} a las ${p.hora} a nombre de ${turno.cliente.nombre}.`)
    : null;

  const titulo =
    turno.estado === "cancelado" ? "Turno cancelado" : pasado || turno.estado !== "confirmado" ? "Turno pasado" : nuevo ? "Turno confirmado" : "Tu turno";

  return (
    <div className="turno-pagina">
      <header className="turno-cabecera">
        <a href="/" className="turno-marca">
          <Logo negocio={negocio} tamano="chico" />
          <span>{negocio.nombre}</span>
        </a>
      </header>

      <main className="turno-cuerpo">
        <Confirmado
          animar={Boolean(nuevo) && turno.estado === "confirmado"}
          estado={turno.estado === "cancelado" ? "cancelado" : pasado ? "pasado" : "confirmado"}
          titulo={titulo}
          fecha={capital(diaLargo(p.iso))}
          hora={p.hora}
          detalle={`${turno.servicio.nombre} · con ${turno.profesional.nombre}`}
        />

        <dl className="turno-datos">
          <div>
            <dt>A nombre de</dt>
            <dd>{turno.cliente.nombre}</dd>
          </div>
          {turno.detalle && (
            <div>
              <dt>{negocio.textos.detalle || "Detalle"}</dt>
              <dd>{turno.detalle}</dd>
            </div>
          )}
          {negocio.direccion && (
            <div>
              <dt>Dónde</dt>
              <dd className="turno-direccion">
                <MapPin className="icono" aria-hidden="true" />
                <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(negocio.direccion)}`} target="_blank" rel="noopener noreferrer">
                  {negocio.direccion}
                </a>
              </dd>
            </div>
          )}
        </dl>

        {turno.estado === "confirmado" && !pasado && recordatorios.length > 0 && (
          <p className="turno-nota">
            <BellRing className="icono" aria-hidden="true" />
            Te escribimos por WhatsApp {recordatorios.map(avisoAntes).join(" y ")} antes para recordártelo.
          </p>
        )}

        <GestionTurno
          codigo={turno.codigo}
          slug={negocio.slug}
          inicio={turno.inicio}
          activo={turno.estado === "confirmado" && !pasado}
          cancelado={turno.estado === "cancelado"}
          editable={editable}
          profesionalId={turno.profesional_id}
          profesionales={profesionales.map(({ id, nombre }) => ({ id, nombre }))}
          textos={negocio.textos}
          zonaHoraria={tz}
          hoyIso={hoy(tz)}
          whatsapp={whatsapp}
          limite={negocio.reservas.cancelarHasta}
        />
      </main>
    </div>
  );
}
