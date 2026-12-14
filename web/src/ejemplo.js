export const ID_EJEMPLO = 'ejemplo';

export const rutaActual = () => (import.meta.env.VITE_DEMO ? location.hash.slice(1) || '/' : location.pathname);
export const esEjemplo = () => /^\/ejemplo(\/|$|\?)/.test(rutaActual());

// El ejemplo usa otros datos, así que se entra y se sale de él recargando la página.
export const enlace = (ruta) => (import.meta.env.VITE_DEMO ? `#${ruta}` : ruta);
export const linkPublico = (id) => (import.meta.env.VITE_DEMO ? `${location.origin}${location.pathname}#/${id}` : `${location.origin}/${id}`);
