import "../panel.css";
import { ExternalLink, LogOut } from "lucide-react";
import { exigirSesion } from "@/lib/sesion";
import { modoDemo } from "@/lib/config";
import { salir } from "@/app/admin/acciones";
import Logo from "@/componentes/Logo";
import NavPanel from "@/componentes/panel/NavPanel";
import BarraDemo from "@/componentes/BarraDemo";

export const metadata = { title: "Panel", robots: { index: false } };

export default async function LayoutPanel({ children }) {
  const negocio = await exigirSesion();
  return (
    <>
      <div className="panel">
        <aside className="panel-lateral">
          <div className="panel-arriba">
            <a href="/admin" className="panel-marca">
              <Logo negocio={negocio} tamano="chico" />
              <div>
                <strong>{negocio.nombre}</strong>
                <span>Panel</span>
              </div>
            </a>
            <form action={salir} className="salir-movil">
              <button type="submit" className="boton boton-fantasma boton-chico" aria-label="Salir">
                <LogOut className="icono" aria-hidden="true" />
              </button>
            </form>
          </div>
          <NavPanel equipo={negocio.textos.Profesionales} icono={negocio.textos.iconoEquipo} />
          <div className="panel-pie">
            <a href="/" target="_blank" rel="noopener noreferrer">
              <ExternalLink className="icono" aria-hidden="true" />
              Ver página de reservas
            </a>
            <form action={salir}>
              <button type="submit">
                <LogOut className="icono" aria-hidden="true" />
                Salir
              </button>
            </form>
          </div>
        </aside>
        <div className="panel-contenido">
          {modoDemo && <BarraDemo actual={negocio.slug} enPanel />}
          {children}
        </div>
      </div>
    </>
  );
}
