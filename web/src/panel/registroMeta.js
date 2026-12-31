// La ventana de Meta donde el dueño conecta el número que ya usa en WhatsApp Business (Embedded Signup v5).
const SDK = 'https://connect.facebook.net/es_LA/sdk.js';
let cargando = null;

const esDeFacebook = (origen) => {
  try {
    const { protocol, hostname } = new URL(origen);
    return protocol === 'https:' && (hostname === 'facebook.com' || hostname.endsWith('.facebook.com'));
  } catch {
    return false;
  }
};

// Se carga antes del toque: si la ventana se abre después de una espera, el navegador la bloquea.
export function cargarMeta({ appId, version }) {
  cargando ??= new Promise((listo, fallo) => {
    const script = Object.assign(document.createElement('script'), { src: SDK, async: true, crossOrigin: 'anonymous' });
    script.onload = () => {
      window.FB.init({ appId, version, xfbml: false, cookie: false });
      listo(window.FB);
    };
    script.onerror = () => {
      cargando = null;
      script.remove();
      fallo(new Error('No pudimos cargar la ventana de Meta. Si usás un bloqueador de anuncios, apagalo para este sitio y recargá la página.'));
    };
    document.head.append(script);
  });
  return cargando;
}

export function leerAviso(datos) {
  let aviso = datos;
  if (typeof datos === 'string') {
    try {
      aviso = JSON.parse(datos);
    } catch {
      return null;
    }
  }
  if (aviso?.type !== 'WA_EMBEDDED_SIGNUP') return null;
  const d = aviso.data ?? {};
  return {
    termino: String(aviso.event ?? '').startsWith('FINISH'),
    error: d.error_message ?? '',
    wabaId: String(d.waba_id ?? d.waba_ids?.[0] ?? ''),
    phoneNumberId: String(d.phone_number_id ?? d.phone_number_ids?.[0] ?? '')
  };
}

// Devuelve { codigo, wabaId, phoneNumberId }, o null si cerró la ventana sin terminar. El código dura 30 segundos.
export function abrirMeta(FB, configId) {
  return new Promise((listo, fallo) => {
    let aviso = null;
    const escuchar = (e) => {
      if (esDeFacebook(e.origin)) aviso = leerAviso(e.data) ?? aviso;
    };
    window.addEventListener('message', escuchar);
    FB.login(
      (respuesta) => {
        // El aviso con los números puede llegar un instante después que el código.
        setTimeout(() => {
          window.removeEventListener('message', escuchar);
          const codigo = respuesta?.authResponse?.code;
          if (codigo) listo({ codigo, wabaId: aviso?.wabaId ?? '', phoneNumberId: aviso?.phoneNumberId ?? '' });
          else if (aviso?.error) fallo(new Error(`Meta no terminó la conexión: ${aviso.error}`));
          else listo(null);
        }, aviso ? 0 : 800);
      },
      { config_id: configId, response_type: 'code', override_default_response_type: true, extras: { version: 'v5' } }
    );
  });
}
