// Achica la imagen elegida para guardarla dentro de la ficha (sin servicio de archivos aparte).
export async function achicarImagen(archivo, { lado = 256, recortar = false, proporcion = 1, maximo = 140000 } = {}) {
  if (!archivo?.type?.startsWith('image/') || archivo.type === 'image/svg+xml') {
    throw new Error('Elegí una foto o imagen (JPG, PNG o WebP)');
  }
  const imagen = await createImageBitmap(archivo).catch(() => {
    throw new Error('No pudimos abrir esa imagen');
  });
  // Recortar deja el centro con esa proporción (1 es un cuadrado).
  const ancho = recortar ? Math.min(imagen.width, imagen.height * proporcion) : imagen.width;
  const alto = recortar ? ancho / proporcion : imagen.height;
  const escala = Math.min(1, lado / Math.max(ancho, alto));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.max(1, Math.round(ancho * escala));
  lienzo.height = Math.max(1, Math.round(alto * escala));
  lienzo
    .getContext('2d')
    .drawImage(imagen, (imagen.width - ancho) / 2, (imagen.height - alto) / 2, ancho, alto, 0, 0, lienzo.width, lienzo.height);
  imagen.close();
  for (const calidad of [0.9, 0.75, 0.6, 0.45]) {
    const dato = lienzo.toDataURL('image/webp', calidad);
    if (dato.length <= maximo) return dato;
  }
  throw new Error('La imagen es demasiado pesada. Probá con otra.');
}
