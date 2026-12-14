import "./reserva.css";

export default function NoEncontrado() {
  return (
    <main className="turno-pagina">
      <div className="vacio" style={{ marginTop: 80 }}>
        <strong>No encontramos esta página</strong>
        <p>Puede que el enlace esté incompleto o que el turno ya no exista.</p>
        <a className="boton boton-chico" href="/">Ir a reservar</a>
      </div>
    </main>
  );
}
