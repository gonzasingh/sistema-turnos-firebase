import { negocioActual } from "@/lib/negocio";
import { db } from "@/lib/datos";
import { urlBase } from "@/lib/url";

const formato = (fecha) => new Date(fecha).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const escapar = (s = "") => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

export async function GET(_, { params }) {
  const { codigo } = await params;
  const negocio = await negocioActual();
  const turno = await db.turnoPorCodigo(negocio.slug, codigo);
  if (!turno || turno.estado === "cancelado") return new Response("No encontramos ese turno", { status: 404 });

  const base = await urlBase();
  const lineas = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//turnos//es",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${turno.id}@turnos`,
    `DTSTAMP:${formato(new Date())}`,
    `DTSTART:${formato(turno.inicio)}`,
    `DTEND:${formato(turno.fin)}`,
    `SUMMARY:${escapar(`${turno.servicio.nombre} · ${negocio.nombre}`)}`,
    `DESCRIPTION:${escapar(`Con ${turno.profesional.nombre}${turno.detalle ? ` · ${turno.detalle}` : ""}\nCambiar o cancelar: ${base}/turno/${turno.codigo}`)}`,
    negocio.direccion ? `LOCATION:${escapar(negocio.direccion)}` : null,
    "BEGIN:VALARM",
    "TRIGGER:-PT1H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapar(`Turno en ${negocio.nombre}`)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);

  return new Response(lineas.join("\r\n"), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="turno-${turno.codigo}.ics"`,
    },
  });
}
