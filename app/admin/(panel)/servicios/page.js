import { Plus } from "lucide-react";
import { exigirSesion } from "@/lib/sesion";
import { db } from "@/lib/datos";
import { guardarServicio } from "@/app/admin/acciones";
import BotonGuardar from "@/componentes/panel/BotonGuardar";

export const metadata = { title: "Servicios" };

const duraciones = [15, 20, 30, 40, 45, 60, 75, 90, 120, 150, 180, 240];

function CampoDuracion({ valor, id }) {
  const opciones = duraciones.includes(valor) ? duraciones : [...duraciones, valor].sort((a, b) => a - b);
  return (
    <>
      <label className="oculto" htmlFor={id}>Duración</label>
      <select id={id} className="entrada" name="duracion" defaultValue={valor}>
        {opciones.map((m) => (
          <option key={m} value={m}>
            {m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`}
          </option>
        ))}
      </select>
    </>
  );
}

export default async function Servicios() {
  const negocio = await exigirSesion();
  const lista = await db.servicios(negocio.slug, { todos: true });

  return (
    <>
      <header className="cabecera">
        <div>
          <h1>Servicios</h1>
          <p>La duración define cuánto lugar ocupa cada turno en la agenda. El precio es opcional y se muestra al reservar.</p>
        </div>
      </header>

      <ul className="lista-editable" style={{ maxWidth: 860 }}>
        {lista.map((s) => (
          <li key={s.id}>
            <form action={guardarServicio} className={`item-editable item-servicio ${s.activo ? "" : "item-inactivo"}`}>
              <input type="hidden" name="id" value={s.id} />
              <label className="oculto" htmlFor={`s-${s.id}`}>Nombre</label>
              <input id={`s-${s.id}`} className="entrada campo-nombre" name="nombre" defaultValue={s.nombre} maxLength={80} required />
              <CampoDuracion valor={s.duracion} id={`d-${s.id}`} />
              <label className="oculto" htmlFor={`p-${s.id}`}>Precio</label>
              <input id={`p-${s.id}`} className="entrada mono" name="precio" inputMode="decimal" placeholder="Precio" defaultValue={s.precio ?? ""} />
              <label className="casilla">
                <input type="checkbox" name="activo" defaultChecked={s.activo} />
                Activo
              </label>
              <BotonGuardar />
            </form>
          </li>
        ))}
      </ul>

      <form action={guardarServicio} className="item-editable item-servicio" style={{ maxWidth: 860, marginTop: 20 }}>
        <label className="oculto" htmlFor="nuevo-servicio">Nombre</label>
        <input id="nuevo-servicio" className="entrada campo-nombre" name="nombre" placeholder="Nombre del servicio" maxLength={80} required />
        <CampoDuracion valor={60} id="nueva-duracion" />
        <label className="oculto" htmlFor="nuevo-precio">Precio</label>
        <input id="nuevo-precio" className="entrada mono" name="precio" inputMode="decimal" placeholder="Precio" />
        <span className="solo-escritorio-panel" />
        <BotonGuardar>
          <Plus className="icono" aria-hidden="true" />
          Agregar
        </BotonGuardar>
      </form>
    </>
  );
}
