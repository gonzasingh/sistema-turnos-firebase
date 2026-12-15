import { useId, useState } from 'react';

function topeLindo(max) {
  if (max <= 4) return 4;
  const base = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 2.5, 5, 10].map((x) => x * base).find((x) => x >= max) ?? max;
}

// datos: [{ clave, etiqueta, corta, valor, detalle }]
export function Columnas({ titulo, datos, formato = String, destacada, alto = 160 }) {
  const [activa, setActiva] = useState(null);
  const id = useId();
  const tope = topeLindo(Math.max(...datos.map((d) => d.valor), 0));
  const visible = datos[activa];
  const salto = Math.ceil(datos.length / 8);
  return (
    <figure className="grafico">
      <div className="grafico-lienzo" style={{ '--alto-grafico': `${alto}px` }} onPointerLeave={() => setActiva(null)}>
        <div className="grafico-ejes" aria-hidden="true">
          {[1, 0.5, 0].map((f) => (
            <span key={f} className="numeros" style={{ bottom: `${f * 100}%` }}>
              {formato(tope * f)}
            </span>
          ))}
        </div>
        <div className="grafico-columnas" role="list" aria-label={titulo}>
          {datos.map((d, i) => (
            <div
              key={d.clave}
              role="listitem"
              tabIndex={0}
              className={`columna ${destacada === d.clave ? 'destacada' : ''}`}
              aria-label={`${d.etiqueta}: ${formato(d.valor)}${d.detalle ? `, ${d.detalle}` : ''}`}
              onPointerEnter={() => setActiva(i)}
              onFocus={() => setActiva(i)}
              onBlur={() => setActiva(null)}
            >
              <span className="columna-barra" style={{ height: d.valor ? `max(3px, ${(d.valor / tope) * 100}%)` : 0 }} />
              {i % salto === 0 && <span className="columna-etiqueta">{d.corta}</span>}
            </div>
          ))}
          {visible && (
            <div className="globo" role="presentation" style={{ left: `${((activa + 0.5) / datos.length) * 100}%`, '--corrido': `${(-activa / Math.max(1, datos.length - 1)) * 100}%` }}>
              <strong className="numeros">{formato(visible.valor)}</strong>
              <span>{visible.etiqueta}</span>
              {visible.detalle && <span>{visible.detalle}</span>}
            </div>
          )}
        </div>
      </div>
      <details className="grafico-tabla">
        <summary>Ver como tabla</summary>
        <table aria-describedby={id}>
          <caption id={id} className="solo-lector">
            {titulo}
          </caption>
          <tbody>
            {datos.map((d) => (
              <tr key={d.clave}>
                <th scope="row">{d.etiqueta}</th>
                <td className="numeros">{formato(d.valor)}</td>
                {d.detalle && <td className="apagado">{d.detalle}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

// datos: [{ clave, nombre, valor, detalle }]
export function Barras({ datos, formato = String }) {
  const max = Math.max(...datos.map((d) => d.valor), 1);
  return (
    <ul className="barras">
      {datos.map((d) => (
        <li key={d.clave}>
          <span className="barras-nombre">
            <span className="t-titulo">{d.nombre}</span>
            {d.detalle && <span className="t-chico apagado numeros">{d.detalle}</span>}
          </span>
          <span className="barras-pista">
            <span className="barras-barra" style={{ width: `${(d.valor / max) * 100}%` }} />
            <span className="t-chico numeros">{formato(d.valor)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Medidor({ valor, etiqueta }) {
  return (
    <span className="medidor" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(valor * 100)} aria-label={etiqueta}>
      <span style={{ '--lleno': `${Math.min(1, Math.max(0, valor)) * 100}%` }} />
    </span>
  );
}
