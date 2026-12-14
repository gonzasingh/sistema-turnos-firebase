import { esEjemplo } from '../ejemplo.js';

// El turnero de ejemplo corre en memoria: se puede tocar todo sin cuenta y sin guardar nada.
export const datos =
  import.meta.env.VITE_DEMO || !import.meta.env.VITE_FIREBASE_API_KEY || esEjemplo()
    ? (await import('./demo.js')).datos
    : (await import('./firebase.js')).datos;
