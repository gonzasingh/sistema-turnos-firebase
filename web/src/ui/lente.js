import { useLayoutEffect } from 'react';

const NS = 'http://www.w3.org/2000/svg';
const refracta = /Chrome\//.test(navigator.userAgent);
let total = 0;

function mapa(ancho, alto, radio, canto) {
  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  const c = lienzo.getContext('2d');
  const datos = c.createImageData(ancho, alto);
  for (let j = 0; j < alto; j++) {
    for (let i = 0; i < ancho; i++) {
      const sx = i + 0.5 - ancho / 2;
      const sy = j + 0.5 - alto / 2;
      const px = Math.abs(sx) - (ancho / 2 - radio);
      const py = Math.abs(sy) - (alto / 2 - radio);
      const qx = Math.max(px, 0);
      const qy = Math.max(py, 0);
      const largo = Math.hypot(qx, qy);
      const t = Math.min(1, Math.max(0, 1 + (largo + Math.min(Math.max(px, py), 0) - radio) / canto));
      const fuerza = 1 - Math.sqrt(1 - t * t);
      let nx = 0;
      let ny = 0;
      if (largo > 0) {
        nx = (qx / largo) * Math.sign(sx);
        ny = (qy / largo) * Math.sign(sy);
      } else if (px > py) nx = Math.sign(sx);
      else ny = Math.sign(sy);
      datos.data.set([128 - nx * fuerza * 127, 128 - ny * fuerza * 127, 128, 255], (j * ancho + i) * 4);
    }
  }
  c.putImageData(datos, 0, 0);
  return lienzo.toDataURL();
}

const nodo = (nombre, atributos) => {
  const n = document.createElementNS(NS, nombre);
  Object.entries(atributos).forEach(([k, v]) => n.setAttribute(k, v));
  return n;
};

export function useLente(ref, { canto = 24, fuerza = 74, desenfoque = 3.2, color = 'saturate(1.5)', alMover = false } = {}) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!refracta || !el) return;
    const id = `lente-${++total}`;
    const svg = nodo('svg', { width: 0, height: 0, 'aria-hidden': true, style: 'position:absolute' });
    const filtro = nodo('filter', { id, 'color-interpolation-filters': 'sRGB', filterUnits: 'userSpaceOnUse', x: 0, y: 0 });
    const imagen = nodo('feImage', { x: 0, y: 0, preserveAspectRatio: 'none', result: 'mapa' });
    const corre = nodo('feDisplacementMap', { in: 'suave', in2: 'mapa', xChannelSelector: 'R', yChannelSelector: 'G' });
    filtro.append(imagen, nodo('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: desenfoque, result: 'suave' }), corre);
    svg.append(filtro);
    document.body.append(svg);
    const medir = () => {
      const ancho = el.offsetWidth;
      const alto = el.offsetHeight;
      if (!ancho || !alto) return;
      const borde = Math.min(canto, alto * 0.25);
      const radio = Math.min(alto / 2, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0);
      imagen.setAttribute('href', mapa(ancho, alto, radio, borde));
      corre.setAttribute('scale', (fuerza * borde) / canto);
      [filtro, imagen].forEach((n) => {
        n.setAttribute('width', ancho);
        n.setAttribute('height', alto);
      });
      if (alMover) el.style.setProperty('--lente', `url(#${id}) ${color}`);
      else el.style.backdropFilter = `url(#${id}) ${color}`;
    };
    let espera = 0;
    const tamanio = new ResizeObserver(() => {
      clearTimeout(espera);
      if (alMover) espera = setTimeout(medir, 160);
      else medir();
    });
    tamanio.observe(el);
    return () => {
      clearTimeout(espera);
      tamanio.disconnect();
      svg.remove();
      el.style.backdropFilter = '';
    };
  }, [ref, canto, fuerza, desenfoque, color, alMover]);
}
