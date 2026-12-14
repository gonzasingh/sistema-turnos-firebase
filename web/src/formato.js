const moneda = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
const corto = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 });

export const pesos = (n) => moneda.format(n ?? 0);
export const pesosCorto = (n) => (Math.abs(n) >= 100000 ? `$ ${corto.format(n)}` : moneda.format(n ?? 0));
export const porciento = (n) => `${Math.round(n * 100)}%`;
export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
