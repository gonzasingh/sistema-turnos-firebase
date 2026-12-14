import "../reserva.css";
import { notFound } from "next/navigation";
import { modoDemo, listaNegocios } from "@/lib/config";
import { variablesTema } from "@/lib/tema";
import Logo from "@/componentes/Logo";
import EntrarDemo from "@/componentes/EntrarDemo";

export const metadata = { title: "Demo por rubro", robots: { index: false } };

export default function Demo() {
  if (!modoDemo) notFound();
  const negocios = listaNegocios();
  return (
    <main className="demo">
      <header className="demo-cabecera">
        <h1>Sistema de turnos</h1>
        <p>El mismo sistema con la marca de cada negocio. Elegí uno para ver la página de reservas y el panel.</p>
      </header>
      <ul className="demo-lista">
        {negocios.map((n) => (
          <li key={n.slug} className="demo-item" data-modo={n.tema.modo} style={variablesTema(n.tema)}>
            <div className="demo-marca">
              <Logo negocio={n} />
              <div>
                <strong>{n.nombre}</strong>
                <span>{n.descripcion}</span>
              </div>
            </div>
            <div className="demo-muestra" aria-hidden="true">
              <span className="opcion" aria-pressed="true">{n.inicial.profesionales[0]}</span>
              <span className="opcion horario mono">10:30</span>
              <span className="boton boton-primario boton-chico">Reservar</span>
            </div>
            <div className="demo-acciones">
              <EntrarDemo slug={n.slug} destino="/">Ver reservas</EntrarDemo>
              <EntrarDemo slug={n.slug} destino="/admin" fantasma>Ver panel</EntrarDemo>
            </div>
          </li>
        ))}
      </ul>
      <p className="demo-pie">
        Clave del panel en modo demo: <span className="mono">demo</span>
      </p>
    </main>
  );
}
