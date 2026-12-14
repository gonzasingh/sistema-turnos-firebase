import Link from "next/link";
import { Trash2 } from "lucide-react";
import { exigirSesion } from "@/lib/sesion";
import { db } from "@/lib/datos";
import { partes, diaLargo, capital } from "@/lib/fechas";
import { borrarBloqueo } from "@/app/admin/acciones";
import EditorHorarios from "@/componentes/panel/EditorHorarios";
import FormBloqueo from "@/componentes/panel/FormBloqueo";
import BotonGuardar from "@/componentes/panel/BotonGuardar";

export const metadata = { title: "Horarios" };

export default async function Horarios({ searchParams }) {
  const negocio = await exigirSesion();
  const { con } = await searchParams;
  const tz = negocio.zonaHoraria;
  const [profesionales, horarios, bloqueos] = await Promise.all([
    db.profesionales(negocio.slug, { todos: true }),
    db.horarios(negocio.slug),
    db.bloqueos(negocio.slug, { desde: new Date() }),
  ]);
  const elegido = profesionales.find((p) => p.id === con) || profesionales[0];
  const texto = (iso) => {
    const p = partes(iso, tz);
    return `${capital(diaLargo(p.iso))} ${p.hora}`;
  };

  return (
    <>
      <header className="cabecera">
        <div>
          <h1>Horarios y bloqueos</h1>
          <p>Los días y horas en que se puede reservar. Los bloqueos tapan feriados, vacaciones o un rato puntual.</p>
        </div>
      </header>

      {profesionales.length === 0 ? (
        <div className="vacio">
          <strong>Primero cargá a tu equipo</strong>
          <Link className="boton boton-chico" href="/admin/equipo">Ir a {negocio.textos.Profesionales}</Link>
        </div>
      ) : (
        <div className="dos-columnas">
          <section className="tarjeta">
            {profesionales.length > 1 && (
              <nav className="filtros" aria-label={`Elegir ${negocio.textos.profesional}`}>
                {profesionales.map((p) => (
                  <Link key={p.id} href={`/admin/horarios?con=${p.id}`} aria-current={p.id === elegido.id ? "true" : undefined} scroll={false}>
                    {p.nombre}
                  </Link>
                ))}
              </nav>
            )}
            <EditorHorarios
              key={elegido.id}
              profesionalId={elegido.id}
              nombre={elegido.nombre}
              varios={profesionales.length > 1}
              inicial={horarios.filter((h) => h.profesional_id === elegido.id).map(({ dia, desde, hasta }) => ({ dia, desde, hasta }))}
            />
          </section>

          <section className="tarjeta">
            <div className="tarjeta-titulo">
              <h2>Bloqueos</h2>
              <p>{bloqueos.length ? `${bloqueos.length} activos` : "Ninguno"}</p>
            </div>
            {bloqueos.length > 0 && (
              <ul className="mini-lista" style={{ marginBottom: 18, gap: 10 }}>
                {bloqueos.map((b) => (
                  <li key={b.id}>
                    <span>
                      <strong style={{ color: "var(--texto)", fontWeight: 600 }}>{b.motivo || "Bloqueado"}</strong>
                      <br />
                      {profesionales.find((p) => p.id === b.profesional_id)?.nombre || "Todo el negocio"} · {texto(b.desde)} → {texto(b.hasta)}
                    </span>
                    <form action={borrarBloqueo}>
                      <input type="hidden" name="id" value={b.id} />
                      <BotonGuardar className="boton boton-fantasma boton-chico">
                        <Trash2 className="icono" aria-hidden="true" />
                        <span className="oculto">Quitar bloqueo</span>
                      </BotonGuardar>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <FormBloqueo profesionales={profesionales.map(({ id, nombre }) => ({ id, nombre }))} />
          </section>
        </div>
      )}
    </>
  );
}
