import Link from "next/link";
import { Search } from "lucide-react";
import { exigirSesion } from "@/lib/sesion";
import { db } from "@/lib/datos";
import { partes } from "@/lib/fechas";
import { mostrarTelefono } from "@/lib/telefono";

export const metadata = { title: "Clientes" };

export default async function Clientes({ searchParams }) {
  const negocio = await exigirSesion();
  const { q = "" } = await searchParams;
  const busqueda = String(q).slice(0, 60);
  const lista = await db.clientes(negocio.slug, { busqueda });
  const ahora = Date.now();
  const tz = negocio.zonaHoraria;
  const corta = (iso) => {
    const p = partes(iso, tz);
    return `${String(p.dia).padStart(2, "0")}/${String(p.mes).padStart(2, "0")}/${String(p.anio).slice(2)}`;
  };

  const filas = lista
    .map((c) => {
      const validos = (c.turnos || []).filter((t) => t.estado !== "cancelado");
      const pasados = validos.filter((t) => new Date(t.inicio) <= ahora).sort((a, b) => b.inicio.localeCompare(a.inicio));
      const futuros = validos.filter((t) => new Date(t.inicio) > ahora).sort((a, b) => a.inicio.localeCompare(b.inicio));
      return { ...c, cantidad: validos.length, ultimo: pasados[0]?.inicio, proximo: futuros[0]?.inicio };
    })
    .sort((a, b) => (b.proximo ? 1 : 0) - (a.proximo ? 1 : 0) || a.nombre.localeCompare(b.nombre));

  return (
    <>
      <header className="cabecera">
        <div>
          <h1>Clientes</h1>
          <p>
            {filas.length} {filas.length === 1 ? "cliente" : "clientes"}
            {busqueda ? ` con “${busqueda}”` : ""}
          </p>
        </div>
        <form className="buscador" role="search">
          <Search className="icono" aria-hidden="true" />
          <label className="oculto" htmlFor="buscar">Buscar por nombre o teléfono</label>
          <input id="buscar" className="entrada" type="search" name="q" defaultValue={busqueda} placeholder="Buscar por nombre o teléfono" />
        </form>
      </header>

      {filas.length === 0 ? (
        <div className="vacio">
          <strong>{busqueda ? "No encontramos a nadie con esa búsqueda" : "Todavía no hay clientes"}</strong>
          <p>{busqueda ? "Probá con otra parte del nombre o los últimos números del teléfono." : "Aparecen solos cuando alguien reserva."}</p>
        </div>
      ) : (
        <div className="tabla-envoltorio">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Nombre</th>
                <th scope="col">WhatsApp</th>
                <th scope="col" className="numero">Turnos</th>
                <th scope="col" className="numero">Último</th>
                <th scope="col" className="numero">Próximo</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link className="enlace-fila" href={`/admin/clientes/${c.id}`}>
                      {c.nombre}
                    </Link>
                  </td>
                  <td className="mono apagado" style={{ whiteSpace: "nowrap" }}>{mostrarTelefono(c.telefono)}</td>
                  <td className="numero">{c.cantidad}</td>
                  <td className="numero apagado">{c.ultimo ? corta(c.ultimo) : "—"}</td>
                  <td className="numero">{c.proximo ? `${corta(c.proximo)} ${partes(c.proximo, tz).hora}` : <span className="apagado">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
