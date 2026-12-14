// Dibujos de mechones de pelo para el negocio de ejemplo, en lugar de fotos de verdad.
function azar(semilla) {
  let s = semilla;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const aUrl = (svg) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

export function mechones({ ancho = 240, alto = 240, fondo, raiz, puntas, brillo, onda = 18, largo = 1, hebras = 34, giro = 0, semilla = 7 }) {
  const r = azar(semilla);
  const lineas = [];
  const separacion = (ancho * 1.3) / hebras;
  for (let capa = 0; capa < 2; capa++) {
    for (let i = 0; i < hebras; i++) {
      const x = -ancho * 0.15 + i * separacion + (r() - 0.5) * separacion;
      const fin = alto * largo + (largo < 1 ? 0 : 20);
      const a = onda * (0.7 + r() * 0.6);
      const d = `M${x.toFixed(1)} -20C${(x + a).toFixed(1)} ${(fin * 0.25).toFixed(1)} ${(x - a).toFixed(1)} ${(fin * 0.45).toFixed(1)} ${x.toFixed(1)} ${(fin * 0.62).toFixed(1)}S${(x + a * 0.6).toFixed(1)} ${(fin * 0.9).toFixed(1)} ${x.toFixed(1)} ${fin.toFixed(1)}`;
      const claro = r() < 0.22;
      lineas.push(`<path d="${d}" stroke="${claro ? brillo : 'url(#m)'}" stroke-width="${(separacion * (claro ? 0.28 : 1.15)).toFixed(1)}" opacity="${claro ? (0.35 + r() * 0.4).toFixed(2) : (0.78 + r() * 0.22).toFixed(2)}"/>`);
    }
  }
  return aUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ancho} ${alto}" width="${ancho}" height="${alto}" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="m" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${alto * Math.min(1, largo)}"><stop offset=".15" stop-color="${raiz}"/><stop offset=".85" stop-color="${puntas}"/></linearGradient></defs><rect width="100%" height="100%" fill="${fondo}"/><g fill="none" stroke-linecap="butt" transform="rotate(${giro} ${ancho / 2} ${alto / 2}) scale(${giro ? 1.25 : 1}) translate(${giro ? -ancho * 0.1 : 0} ${giro ? -alto * 0.1 : 0})">${lineas.join('')}</g></svg>`
  );
}
