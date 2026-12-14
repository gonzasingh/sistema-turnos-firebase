import Link from "next/link";
import { Plus } from "lucide-react";
import { exigirSesion } from "@/lib/sesion";
import { db } from "@/lib/datos";
import { guardarProfesional } from "@/app/admin/acciones";
import { resumenSemanal } from "@/lib/horarios";
import BotonGuardar from "@/componentes/panel/BotonGuardar";

export const metadata = { title: "Equipo" };

export default async function Equipo() {
  const negocio = await exigirSesion();
  const [lista, horarios] = await Promise.all([db.profesionales(negocio.slug, { todos: true }), db.horarios(negocio.slug)]);
  const { Profesionales, profesional } = negocio.textos;

  return (
    <>
      <header className="cabecera">
        <div>
          <h1>{Profesionales}</h1>
          <p>Cada uno tiene su propia agenda. Si alguien deja de atender, desactivalo y no aparece más para reservar.</p>
        </div>
      </header>

      <ul className="lista-editable" style={{ maxWidth: 760 }}>
        {lista.map((p) => {
          const semana = resumenSemanal(horarios.filter((h) => h.profesional_id === p.id));
          return (
            <li key={p.id}>
              <form action={guardarProfesional} className={`item-editable ${p.activo ? "" : "item-inactivo"}`}>
                <input type="hidden" name="id" value={p.id} />
                <div style={{ display: "grid", gap: 6, minWidth: 0 }}>
                  <label className="oculto" htmlFor={`n-${p.id}`}>Nombre</label>
                  <input id={`n-${p.id}`} className="entrada" name="nombre" defaultValue={p.nombre} maxLength={60} required />
                  <Link href={`/admin/horarios?con=${p.id}`} className="fila-sub" style={{ paddingLeft: 2 }}>
                    {semana.length ? semana.map((s) => `${s.dias} ${s.horas}`).join(" · ") : "Sin horarios cargados"}
                  </Link>
                </div>
                <label className="casilla">
                  <input type="checkbox" name="activo" defaultChecked={p.activo} />
                  Activo
                </label>
                <BotonGuardar />
              </form>
            </li>
          );
        })}
      </ul>

      <form action={guardarProfesional} className="item-editable" style={{ maxWidth: 760, marginTop: 20, gridTemplateColumns: "1fr auto" }}>
        <label className="oculto" htmlFor="nuevo-profesional">Nombre</label>
        <input id="nuevo-profesional" className="entrada" name="nombre" placeholder={`Nombre del nuevo ${profesional}`} maxLength={60} required />
        <BotonGuardar>
          <Plus className="icono" aria-hidden="true" />
          Agregar
        </BotonGuardar>
      </form>
      <p className="paso-ayuda" style={{ marginTop: 10 }}>Después de agregarlo, cargale los días y horarios en Horarios.</p>
    </>
  );
}
