import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { exigirSesion } from "@/lib/sesion";
import { db } from "@/lib/datos";
import { hoy } from "@/lib/fechas";
import FormNuevoTurno from "@/componentes/panel/FormNuevoTurno";

export const metadata = { title: "Nuevo turno" };

export default async function NuevoTurno({ searchParams }) {
  const negocio = await exigirSesion();
  const sp = await searchParams;
  const [servicios, profesionales] = await Promise.all([db.servicios(negocio.slug), db.profesionales(negocio.slug)]);
  const cliente = sp.cliente ? await db.cliente(negocio.slug, String(sp.cliente)) : null;
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(sp.fecha || "") ? sp.fecha : hoy(negocio.zonaHoraria);

  return (
    <>
      <header className="cabecera">
        <div>
          <Link href={`/admin?fecha=${fecha}`} className="boton boton-fantasma boton-chico" style={{ marginLeft: -10, marginBottom: 6 }}>
            <ArrowLeft className="icono" aria-hidden="true" />
            Agenda
          </Link>
          <h1>Nuevo turno</h1>
          <p>Para reservas por teléfono o que llegan al local.</p>
        </div>
      </header>
      <div className="tarjeta" style={{ maxWidth: 640 }}>
        <FormNuevoTurno
          servicios={servicios.map(({ id, nombre, duracion }) => ({ id, nombre, duracion }))}
          profesionales={profesionales.map(({ id, nombre }) => ({ id, nombre }))}
          textos={negocio.textos}
          ejemploTelefono={negocio.telefono.ejemplo}
          inicial={{
            fecha,
            hora: /^\d{2}:\d{2}$/.test(sp.hora || "") ? sp.hora : "",
            profesional_id: sp.profesional || profesionales[0]?.id || "",
            servicio_id: servicios[0]?.id || "",
            nombre: cliente?.nombre || "",
            telefono: cliente?.telefono ? cliente.telefono.replace(new RegExp(`^${negocio.telefono.pais}${negocio.telefono.movil || ""}`), "") : "",
            detalle: "",
          }}
        />
      </div>
    </>
  );
}
