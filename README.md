# Sa-Turno

Reservas online, avisos por WhatsApp y un panel con agenda, caja y reportes para cada negocio. Un solo proyecto de Firebase atiende a varios: cada uno tiene su link, y quien administra los maneja a todos.

## Carpetas

- `web/`: página principal, reservas y panel (React + Vite)
- `api/`: reservar, cambiar, cancelar y los pedidos que llegan desde la página principal, para publicar en Vercel
- `functions/`: Cloud Functions (lo mismo, más la cola de mensajes y el webhook de Meta)
- `whatsapp-web/`: servicio aparte para los negocios que mandan por WhatsApp Web
- `negocios/`: negocios de ejemplo (para la demo y para cargar los primeros)
- `compartido/`: lógica que usan la web, las functions y el servicio de WhatsApp Web

## Probarlo sin Firebase

```
cd web
npm install
npm run dev
```

Sin `.env` arranca en modo demo, con datos de ejemplo en memoria. Acepta cualquier usuario y clave.

## Quién ve qué

| Dirección | Quién entra |
| --- | --- |
| `/` | Cualquiera: qué ofrece Sa-Turno y el formulario para pedir un turnero. |
| `/ejemplo` | Cualquiera: un negocio inventado, en memoria. También `/ejemplo/panel`. |
| `/ingresar` | El administrador sigue a `/admin`; cada dueño, a su panel. |
| `/admin` | Solo el administrador (usuario `admin`): pedidos, lista de turneros, alta, pausa, baja y accesos. Puede abrir el panel de cualquiera. |
| `/el-negocio` | Los clientes, para sacar turno. No tiene forma de llegar a los otros negocios. |
| `/el-negocio/panel` | El dueño, con el usuario y la clave que le dio el administrador, y el administrador. |

Lo que impide que un negocio vea a otro son las reglas de `firestore.rules`, no la pantalla: hay que publicarlas (`firebase deploy --only firestore:rules`).

## La cuenta del administrador

1. En la consola de Firebase, Authentication › Sign-in method, activá Email/Contraseña. En Settings › User actions conviene desactivar el registro de usuarios: las cuentas las crea el administrador.
2. Con la clave de cuenta de servicio, creá tu cuenta. Te pide la clave sin mostrarla y no queda en ningún archivo:

   ```
   GOOGLE_APPLICATION_CREDENTIALS=/ruta/clave-firebase.json node functions/herramientas/crear-admin.js
   ```

Para cambiarla, volvé a correrlo.

## En Vercel, sin plan Blaze

`vercel.json` publica dos servicios: `web` en `/` y `api` en `/api`. Alcanza con el plan gratis de Firebase; los mensajes los manda `whatsapp-web`, así que la API oficial de Meta queda afuera.

1. En Vercel cargá las variables `VITE_FIREBASE_*` de `web/.env.ejemplo`.
2. Cargá `FIREBASE_SERVICE_ACCOUNT` con el contenido completo de la clave de cuenta de servicio, marcada como sensible. No la subas al repo.
3. Publicá las reglas de Firestore y creá la cuenta del administrador (arriba).

Para correrlo en tu compu: copiá `api/.env.ejemplo` a `api/.env` y corré `npm --prefix api run dev` junto con la web.

El plan Hobby de Vercel es solo para uso no comercial.

## Puesta en marcha con Cloud Functions

Para este camino la web se compila con `VITE_CLOUD_FUNCTIONS=1`.

Hace falta Node 22, `firebase-tools` y un proyecto de Firebase en plan Blaze (las Functions y las tareas programadas lo piden; con pocos negocios el uso suele entrar en la cuota gratis, pero hay que cargar una tarjeta).

1. En la consola de Firebase activá Authentication con Email/Contraseña y creá la base de Firestore en `southamerica-east1`.
2. Copiá `.firebaserc.ejemplo` a `.firebaserc` y poné el id del proyecto.
3. Registrá una app web en Configuración del proyecto, copiá `web/.env.ejemplo` a `web/.env` y completalo con esos datos.
4. Cargá los secretos. Si ningún negocio usa la API oficial, igual crealos con cualquier valor:

   ```
   firebase functions:secrets:set META_TOKEN
   firebase functions:secrets:set META_APP_SECRET
   firebase functions:secrets:set META_VERIFY_TOKEN
   ```

5. Instalá y subí todo. La primera vez te pide `APP_URL`: la dirección pública de la web (por ejemplo `https://tu-proyecto.web.app`).

   ```
   npm --prefix web install
   npm --prefix functions install
   firebase deploy
   ```

6. Generá una clave de cuenta de servicio (Configuración del proyecto › Cuentas de servicio), guardala como `clave-firebase.json` en la raíz y cargá los negocios:

   ```
   cd functions
   GOOGLE_APPLICATION_CREDENTIALS=../clave-firebase.json node herramientas/sync-negocios.js
   GOOGLE_APPLICATION_CREDENTIALS=../clave-firebase.json node herramientas/crear-usuario.js dueño@mail.com unaClave taller-ruiz "Nombre"
   ```

La página de reservas queda en `https://tu-dominio/taller-ruiz` y el panel en `https://tu-dominio/taller-ruiz/panel`.

## Cliente nuevo

En `/admin`, **Nuevo turnero**: nombre, link, rubro, usuario y clave. Si vino por un pedido, **Crear turnero** completa los datos. Arranca con los servicios típicos del rubro, sin precio. Al terminar muestra los datos para mandarle (la clave no se vuelve a ver; si la pierde, **Acceso** le pone otra).

El dueño completa lo suyo desde su panel:

| Sección | Qué carga |
| --- | --- |
| Mi negocio | Nombre, descripción, dirección, WhatsApp, Instagram, portada, logo, colores y reglas de reserva |
| Servicios | Foto, nombre, categoría, descripción, duración, precio y si el tiempo aproximado se muestra |
| Equipo | Personal, con foto opcional |
| Horarios | El del local, el de cada persona, feriados y bloqueos |
| WhatsApp | Vincular el número, qué avisos salen y con qué texto |

Además tiene Inicio (resumen del día), Agenda, Clientes, Caja (cobros, gastos y comisiones) y Reportes.

**Pausar** un turnero corta las reservas sin borrar nada; el dueño sigue entrando a su panel. **Eliminar** borra turnos, clientes y accesos, y no se puede deshacer.

## Planes

Están en `compartido/planes.js`: precio, tope de equipo y qué funciones trae cada uno. La página principal, el panel y los avisos de WhatsApp leen de ahí.

| | Prueba (30 días) | Básico, $16.000 | Pro, $30.000 |
| --- | --- | --- | --- |
| Turnos por mes | Sin tope | 100 (los cancelados no cuentan) | Sin tope |
| Servicios | Sin tope | 5, en el orden del panel | Sin tope |
| Equipo | Sin límite | Hasta 3 | Sin límite |
| Clientes | Completo | Lista, historial y descarga | Además notas y filtros |
| Caja y comisiones | Sí | No | Sí |
| Reportes | Sí | No | Sí |
| Google Calendar | Sí | Sí | Sí |
| Confirmación, cambios y cancelaciones por WhatsApp | Sí | Sí | Sí |
| Recordatorios automáticos | Sí | No, se mandan a mano desde Inicio | Sí |
| Reserva en el chat | Sí | No | Sí |

El tope de turnos y el de servicios los controla la API al reservar (`compartido/reservas.js`), así que valen para la web, el panel y el chat. Si un turnero pasa de Pro a Básico con más de 5 servicios, en la página de reservas quedan los primeros 5 y el resto se marca en el panel.

Todo turnero nuevo arranca en prueba. Al vencer no se corta nada solo: el dueño ve el aviso en Inicio y en `/admin` aparece **Prueba vencida**. Desde **Plan** elegís Básico o Pro, y desde **Pausar** lo frenás. El dueño no puede cambiarse el plan: las reglas de Firestore solo se lo dejan al administrador. Un negocio sin el campo `plan` cuenta como Pro.

## Google Calendar

En la Agenda, **Google Calendar** le da al negocio un link privado `/api/calendario/<token>.ics` con sus turnos de los últimos 60 días en adelante. Google lo vuelve a leer cada algunas horas. El token está en `calendarios/<token>` y en `negocios/<id>/privado/calendario`; **Cambiar el link** crea otro y el anterior deja de andar. Quien reserva puede sumar su turno con el botón de la confirmación.

## Contacto y textos legales

`web/src/marca/contacto.js` tiene el WhatsApp y el correo de Sa-Turno, y los datos del titular (nombre o razón social, CUIT, domicilio y jurisdicción). Lo que esté vacío no se muestra. Los términos y la política de privacidad están en `web/src/legal/Legal.jsx`, en `/terminos` y `/privacidad`. Si cambian, actualizá también la fecha de `ACTUALIZADO`.

El logo, la portada y las fotos se achican en el navegador y se guardan dentro de Firestore, así no hace falta Storage.

### Los negocios de ejemplo

`node herramientas/sync-negocios.js` (desde `functions/`) carga los JSON de `negocios/`. Solo completa lo que falta, nunca pisa lo que se cambió desde un panel. Sus campos:

| Campo | Qué es |
| --- | --- |
| `rubro` | `taller`, `barberia`, `peluqueria`, `odontologia`, `consultorio`, `estetica`, `veterinaria` o `general`. Define cómo se llama a quien atiende (Mecánico, Barbero, Odontóloga…). Se puede pisar con `vocabulario`. |
| `colores.marca` | Color principal. El resto de la paleta sale de ahí. |
| `colores.tema` | `oscuro` o `claro`. |
| `whatsapp.via` | `meta` (API oficial) o `web` (WhatsApp Web). Sin este campo no se mandan mensajes. |
| `whatsapp.numero` | Número público, para el botón "Escribinos". |
| `whatsapp.phoneNumberId` | Solo con `meta`: el id del número en WhatsApp Manager. |
| `reservas.anticipacionMin` | Cuántos minutos antes como mínimo se puede reservar. |
| `reservas.diasVista` | Hasta cuántos días adelante se muestran turnos. |
| `reservas.intervaloMin` | Cada cuántos minutos arranca un turno (múltiplo de 15). |
| `reservas.cambiosHastaMin` | Hasta cuántos minutos antes el cliente puede cambiar o cancelar (por defecto 120). |
| `reservas.maxActivosPorCliente` | Turnos futuros que puede tener un mismo número. |
| `campoExtra` | Un dato más en el formulario: patente, obra social, etc. |
| `inicial` | Servicios, equipo y horario de arranque. Solo se usan la primera vez que se sincroniza. |

## Avisos por WhatsApp

WhatsApp Web no es la vía oficial y Meta puede bloquear un número que manda mucho. En Panel › WhatsApp el dueño apaga todos los avisos o los que no necesite. Con los recordatorios apagados, desde Inicio puede escribirle a cada cliente a mano con el texto ya armado.

Mientras el número no esté vinculado no se programa ningún mensaje, y la página de reservas no promete confirmación por WhatsApp.

## WhatsApp con la API oficial (`via: "meta"`)

1. En developers.facebook.com creá una app de tipo Empresa y agregale WhatsApp. Sumá el número del negocio.
2. Creá un usuario del sistema con permiso sobre la cuenta de WhatsApp y generá un token permanente: va en `META_TOKEN`. La clave secreta de la app va en `META_APP_SECRET`.
3. Configurá el webhook con la URL de la function `webhookWhatsApp` y el mismo texto que pusiste en `META_VERIFY_TOKEN`. Suscribí el campo `messages`.
4. Creá las cuatro plantillas que aparecen en Panel › WhatsApp, con categoría Utilidad, idioma Español (ARG) y el texto tal cual.

Si el cliente escribió en las últimas 24 h el mensaje sale como texto normal. Si no, sale con plantilla. Meta cobra cada mensaje según su tabla de precios.

## WhatsApp Web (`via: "web"`)

Corre en una compu o servidor que quede prendido, no en Firebase.

```
cd whatsapp-web
npm install
cp .env.ejemplo .env
npm start
```

Con `NEGOCIOS=*` atiende a todos los turneros, incluidos los que se creen después; también acepta una lista de ids. Necesita la misma clave de cuenta de servicio. Para vincular un número, en Panel › WhatsApp se toca **Generar código QR** y se escanea. También hay un `Dockerfile`: construilo desde la raíz del repo con `docker build -f whatsapp-web/Dockerfile .`.

Cuando alguien escribe *turno*, el chat le hace elegir servicio, persona, día y horario con mensajes y con *cancelar* anula el suyo. Las reglas son las mismas que usa la web (`compartido/reservas.js`) pero corren en esta máquina, así que esto funciona en el plan gratis de Firebase (Spark), sin publicar las Cloud Functions. La conversación está en `whatsapp-web/src/conversacion.js`.

No es una vía oficial: WhatsApp puede bloquear el número si detecta envíos masivos. Conviene un número dedicado y usarlo solo con clientes que reservan o escriben.

## Cómo funciona por dentro

- Cada turno ocupa bloques de 15 minutos en `ocupados/` con un id fijo por persona, día y hora. La reserva corre en una transacción que crea esos documentos: si dos personas tocan Reservar a la vez, la segunda falla y se le pide otro horario.
- Los mensajes se guardan en `mensajes/` con la hora en que tienen que salir. Si un envío falla se reintenta solo a los 1, 5, 15, 30 y 60 minutos. Después queda como fallido y se puede reintentar desde el panel.
- Si el turno cambia o se cancela, los recordatorios pendientes se anulan y se programan de nuevo.
