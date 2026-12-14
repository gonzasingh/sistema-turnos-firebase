import "./reserva.css";
import { MapPin, Clock } from "lucide-react";
import { negocioActual } from "@/lib/negocio";
import { db } from "@/lib/datos";
import { resumenSemanal } from "@/lib/horarios";
import { enlaceWhatsapp } from "@/lib/telefono";
import { modoDemo } from "@/lib/config";
import Logo from "@/componentes/Logo";
import Reserva from "@/componentes/reserva/Reserva";
import BotonWhatsapp from "@/componentes/reserva/BotonWhatsapp";
import BarraDemo from "@/componentes/BarraDemo";

export default async function Inicio() {
  const negocio = await negocioActual();
  const [servicios, profesionales, horarios] = await Promise.all([
    db.servicios(negocio.slug),
    db.profesionales(negocio.slug),
    db.horarios(negocio.slug),
  ]);
  const activos = new Set(profesionales.map((p) => p.id));
  const atencion = resumenSemanal(horarios.filter((h) => activos.has(h.profesional_id)));
  const whatsapp = negocio.whatsapp ? enlaceWhatsapp(negocio.whatsapp, `Hola ${negocio.nombre}, quería hacer una consulta.`) : null;

  return (
    <>
      {modoDemo && <BarraDemo actual={negocio.slug} />}
      <div className="reserva">
        <aside className="ficha">
          <div className="ficha-marca">
            <Logo negocio={negocio} tamano="grande" />
            <div>
              <h1>{negocio.nombre}</h1>
              {negocio.descripcion && <p>{negocio.descripcion}</p>}
            </div>
          </div>
          <dl className="ficha-datos">
            {negocio.direccion && (
              <div>
                <dt>
                  <MapPin className="icono" aria-hidden="true" />
                  <span className="oculto">Dirección</span>
                </dt>
                <dd>{negocio.direccion}</dd>
              </div>
            )}
            {atencion.length > 0 && (
              <div>
                <dt>
                  <Clock className="icono" aria-hidden="true" />
                  <span className="oculto">Horarios</span>
                </dt>
                <dd>
                  {atencion.map((a) => (
                    <span key={a.dias} className="ficha-horario">
                      <span>{a.dias}</span>
                      <span className="mono">{a.horas}</span>
                    </span>
                  ))}
                </dd>
              </div>
            )}
          </dl>
          {whatsapp && <BotonWhatsapp href={whatsapp} />}
        </aside>

        <main className="reserva-principal">
          <Reserva
            negocio={{
              slug: negocio.slug,
              nombre: negocio.nombre,
              iniciales: negocio.iniciales,
              logo: negocio.logo,
              descripcion: negocio.descripcion,
              textos: negocio.textos,
              telefono: negocio.telefono,
              zonaHoraria: negocio.zonaHoraria,
              whatsapp,
            }}
            servicios={servicios.map(({ id, nombre, duracion, precio }) => ({ id, nombre, duracion, precio }))}
            profesionales={profesionales.map(({ id, nombre }) => ({ id, nombre }))}
          />
        </main>
      </div>
    </>
  );
}
