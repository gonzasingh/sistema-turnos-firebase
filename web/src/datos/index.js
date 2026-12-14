export const datos =
  import.meta.env.VITE_DEMO || !import.meta.env.VITE_FIREBASE_API_KEY
    ? (await import('./demo.js')).datos
    : (await import('./firebase.js')).datos;
