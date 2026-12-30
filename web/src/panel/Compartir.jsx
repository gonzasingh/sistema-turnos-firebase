import { useEffect, useState } from 'react';
import { Boton, Girador, Hoja } from '../ui/index.jsx';
import { linkPublico } from '../ejemplo.js';
import { useCopiar } from '../hooks.js';
import { variablesDeTema } from '../tema.js';

async function cartel(negocio, link) {
  const { default: QR } = await import('qrcode');
  const { vars } = variablesDeTema({ ...negocio.colores, tema: 'claro' });
  const lienzo = document.createElement('canvas');
  lienzo.width = 1080;
  lienzo.height = 1440;
  const c = lienzo.getContext('2d');
  const cielo = c.createLinearGradient(0, 0, 700, 1440);
  cielo.addColorStop(0, vars['--c1']);
  cielo.addColorStop(1, vars['--c2']);
  c.fillStyle = cielo;
  c.fillRect(0, 0, 1080, 1440);
  const amanecer = c.createRadialGradient(1120, 1500, 0, 1120, 1500, 860);
  amanecer.addColorStop(0, vars['--c4']);
  amanecer.addColorStop(0.4, vars['--c3']);
  amanecer.addColorStop(1, `${vars['--c3']}00`);
  c.fillStyle = amanecer;
  c.fillRect(0, 0, 1080, 1440);
  c.fillStyle = '#ffffff';
  c.textAlign = 'center';
  const familia = getComputedStyle(document.body).fontFamily;
  let tam = 96;
  do c.font = `700 ${(tam -= 4)}px ${familia}`;
  while (c.measureText(negocio.nombre).width > 920 && tam > 40);
  c.fillText(negocio.nombre, 540, 190);
  c.font = `500 48px ${familia}`;
  c.fillText('Escaneá y sacá tu turno', 540, 270);
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.roundRect(130, 340, 820, 820, 56);
  c.fill();
  const qr = document.createElement('canvas');
  await QR.toCanvas(qr, link, { margin: 0, width: 700, errorCorrectionLevel: 'M' });
  c.drawImage(qr, 190, 400, 700, 700);
  c.fillStyle = '#ffffff';
  c.font = `500 40px ${familia}`;
  c.fillText(link.replace(/^https?:\/\//, ''), 540, 1270);
  return lienzo.toDataURL('image/png');
}

export default function Compartir({ abierta, negocio, alCerrar }) {
  const copiar = useCopiar();
  const [imagen, setImagen] = useState(null);
  const link = linkPublico(negocio.id);
  const texto = `Sacá tu turno en ${negocio.nombre} desde acá: ${link}`;

  useEffect(() => {
    if (!abierta) return;
    let vigente = true;
    setImagen(null);
    cartel(negocio, link).then((dato) => vigente && setImagen(dato));
    return () => (vigente = false);
  }, [abierta, negocio, link]);

  return (
    <Hoja
      abierta={abierta}
      alCerrar={alCerrar}
      titulo="Compartir mi link"
      subtitulo="Pegalo en Instagram, en WhatsApp o en la puerta del local"
      acciones={
        <>
          <Boton como="a" variante="tonal" icono="chat" href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer">
            WhatsApp
          </Boton>
          <Boton como="a" icono="download" href={imagen ?? undefined} download={`qr-${negocio.id}.png`} aria-disabled={!imagen}>
            Descargar cartel
          </Boton>
        </>
      }
    >
      <div className="compartir">
        <div className="compartir-cartel">{imagen ? <img src={imagen} alt={`Cartel con el código QR de ${negocio.nombre}`} /> : <Girador />}</div>
        <div className="compartir-link">
          <code>{link.replace(/^https?:\/\//, '')}</code>
          <Boton variante="borde" tam="c" icono="content_copy" onClick={() => copiar(link, 'Link copiado')}>
            Copiar
          </Boton>
        </div>
      </div>
    </Hoja>
  );
}
