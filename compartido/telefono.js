export function normalizarTelefono(entrada, pais = '54') {
  let d = String(entrada ?? '').replace(/\D/g, '');
  if (!d) return '';
  if (pais !== '54') {
    if (d.startsWith(pais)) return d;
    return pais + d.replace(/^0+/, '');
  }
  if (d.startsWith('549') && d.length === 13) return d;
  if (d.startsWith('54') && d.length === 12) return '549' + d.slice(2);
  d = d.replace(/^0+/, '');
  if (d.length === 12) {
    for (const largoArea of [2, 3, 4]) {
      if (d.slice(largoArea, largoArea + 2) === '15') {
        const limpio = d.slice(0, largoArea) + d.slice(largoArea + 2);
        if (limpio.length === 10) return '549' + limpio;
      }
    }
  }
  if (d.length === 10) return '549' + d;
  return '';
}

// El número tal como lo guardan las charlas. Los de otro país llevan el + adelante. '' si no está completo.
export function numeroDeContacto(entrada, pais = '54') {
  const texto = String(entrada ?? '').trim();
  const numero = normalizarTelefono(texto, pais) || (texto.startsWith('+') ? texto.replace(/\D/g, '') : '');
  return /^\d{8,15}$/.test(numero) ? numero : '';
}

export function telefonoLegible(e164) {
  const d = String(e164 ?? '');
  if (d.startsWith('549') && d.length === 13) {
    const resto = d.slice(3);
    const area = resto.startsWith('11') ? resto.slice(0, 2) : resto.slice(0, 3);
    const num = resto.slice(area.length);
    return `+54 9 ${area} ${num.slice(0, num.length - 4)}-${num.slice(-4)}`;
  }
  return d ? `+${d}` : '';
}

export function linkWhatsApp(e164, texto = '') {
  return `https://wa.me/${e164}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
}
