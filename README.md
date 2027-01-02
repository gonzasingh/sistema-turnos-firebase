# Sa-Turno

Reservas online, avisos por WhatsApp y un panel con agenda, caja y reportes para cada negocio. Un solo proyecto de Firebase atiende a varios: cada uno tiene su link, y quien administra los maneja a todos.

## Carpetas

- `web/`: página principal, reservas y panel (React + Vite)
- `api/`: reservar, cambiar, cancelar, los pedidos que llegan desde la página principal, el asistente con Gemini y la API oficial de WhatsApp de cada negocio, para publicar en Vercel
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

`vercel.json` publica dos servicios: `web` en `/` y `api` en `/api`. Alcanza con el plan gratis de Firebase. Los mensajes salen por `whatsapp-web` (código QR) o por la API oficial de Meta que cada negocio conecta desde su panel.

1. En Vercel cargá las variables `VITE_FIREBASE_*` de `web/.env.ejemplo`.
2. Cargá `FIREBASE_SERVICE_ACCOUNT` con el contenido completo de la clave de cuenta de servicio, marcada como sensible. No la subas al repo.
3. Cargá `CLAVE_CIFRADO`, marcada como sensible: 32 caracteres al azar o más (`openssl rand -base64 32`). Con ella se cifran la clave de Gemini y el token de Meta de cada negocio. Tiene que ser la misma en el servicio de WhatsApp Web. Si la cambiás, cada negocio tiene que volver a cargar su clave y su token.
4. Para la API oficial de WhatsApp, cargá además `META_APP_SECRET`, `META_VERIFY_TOKEN` y `CRON_SECRET` (más abajo, en [WhatsApp con la API oficial](#whatsapp-con-la-api-oficial-via-meta)).
5. Para cobrar la seña con Mercado Pago, cargá `MP_CLIENT_ID` y `MP_CLIENT_SECRET` (más abajo, en [Seña con Mercado Pago](#seña-con-mercado-pago)). Sin ellas cada negocio pega su propio token. La seña por transferencia no necesita ninguna variable.
6. Publicá las reglas y los índices de Firestore (`firebase deploy --only firestore`) y creá la cuenta del administrador (arriba).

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
| Servicios | Foto, nombre, categoría, descripción, duración, precio, opciones y si el tiempo aproximado se muestra |
| Equipo | Personal, con foto opcional |
| Horarios | El del local, el de cada persona, feriados y bloqueos |
| WhatsApp | Vincular el número, qué avisos salen y con qué texto |

Un servicio puede tener **opciones**: zonas del cuerpo, tamaños o tipos, cada una con su precio y su duración, para todos, para mujeres o para hombres. El cliente elige el servicio y después una o varias opciones, que van en un mismo turno: se suman los precios y los tiempos, y no se mezclan las de mujeres con las de hombres. Con **El cliente puede elegir varias** apagado, elige una sola. La seña, la agenda, la caja, los mensajes y el asistente usan ese total. Si a una le falta el precio, el total queda sin precio. Van en el mismo documento (`opciones`) y para el tope del plan Básico cuentan como un solo servicio. La lógica está en `compartido/opciones.js`.

Además tiene Inicio (resumen del día), Agenda, Clientes, Caja (cobros, señas, gastos y comisiones) y Reportes.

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
| Asistente con Gemini y Chats | Sí | No | Sí |
| API oficial de WhatsApp (Meta) | Sí | Sí | Sí |
| Seña o pago completo, por transferencia o con Mercado Pago | Sí | No | Sí |

El tope de turnos y el de servicios los controla la API al reservar (`compartido/reservas.js`), así que valen para la web, el panel y el chat. Si un turnero pasa de Pro a Básico con más de 5 servicios, en la página de reservas quedan los primeros 5 y el resto se marca en el panel.

Todo turnero nuevo arranca en prueba. Al vencer no se corta nada solo: el dueño ve el aviso en Inicio y en `/admin` aparece **Prueba vencida**. Desde **Plan** elegís Básico o Pro, y desde **Pausar** lo frenás. El dueño no puede cambiarse el plan: las reglas de Firestore solo se lo dejan al administrador. Un negocio sin el campo `plan` cuenta como Pro.

## Google Calendar

En la Agenda, **Google Calendar** le da al negocio un link privado `/api/calendario/<token>.ics` con sus turnos de los últimos 60 días en adelante. Google lo vuelve a leer cada algunas horas. El token está en `calendarios/<token>` y en `negocios/<id>/privado/calendario`; **Cambiar el link** crea otro y el anterior deja de andar. Quien reserva puede sumar su turno con el botón de la confirmación.

## Notificaciones del panel

La campana del panel junta los turnos nuevos, los cambios y las cancelaciones que hicieron los clientes y nadie miró todavía. Con el panel abierto, cada novedad baja desde arriba de la pantalla en el momento.

Para recibirlas con el panel cerrado, en la campana se prende **Avisos en este celular** (o en esta computadora) y se elige qué avisar. Es por dispositivo: cada persona del equipo lo prende en el suyo. Lo que carga el propio negocio no se avisa.

- **Instalar como app.** `/<id>/panel` tiene su propio manifiesto (`/api/app/<id>/manifiesto.json`), así que al instalarlo desde Chrome queda con el nombre y el logo del negocio y abre en su panel. En iPhone los avisos solo funcionan con la app instalada.
- **Claves.** El par de claves con que se firman los avisos se crea solo la primera vez y queda en `sistema/push`. Si se borra, cada dispositivo tiene que volver a prenderlos.
- **Dispositivos.** Están en `negocios/<id>/dispositivos`, sin acceso desde el navegador. Al cerrar la sesión se borra el de ese equipo, y los que vencen o pierden el acceso se borran al intentar mandarles.
- **WhatsApp Web.** Las reservas que toma `whatsapp-web` avisan desde ese servicio: al actualizarlo hay que correr `npm install`.

## Contacto y textos legales

`web/src/marca/contacto.js` tiene el WhatsApp y el correo de Sa-Turno, y los datos del titular (nombre o razón social, CUIT, domicilio y jurisdicción). Lo que esté vacío no se muestra. Los términos y la política de privacidad están en `web/src/legal/Legal.jsx`, en `/terminos` y `/privacidad`. Si cambian, actualizá también la fecha de `ACTUALIZADO`.

El logo, la portada y las fotos se achican en el navegador y se guardan dentro de Firestore, así no hace falta Storage.

### Los negocios de ejemplo

`node herramientas/sync-negocios.js` (desde `functions/`) carga los JSON de `negocios/`. Solo completa lo que falta, nunca pisa lo que se cambió desde un panel. Sus campos:

| Campo | Qué es |
| --- | --- |
| `rubro` | `taller`, `barberia`, `peluqueria`, `odontologia`, `consultorio`, `estetica`, `veterinaria` o `general`. Define cómo se llama a quien atiende (Mecánico, Barbero, Odontóloga…). Se puede pisar con `vocabulario`. |
| `colores.marca` | Color principal. El resto de la paleta sale de ahí. |
| `colores.tema` | `oscuro` o `claro`. Es con el que arranca: cada persona lo cambia con el botón de sol y luna, y queda guardado en su navegador. |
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

WhatsApp Web no es la vía oficial y Meta puede bloquear un número que manda mucho; la API oficial no tiene ese problema. En Panel › WhatsApp el dueño elige cómo se conecta y apaga todos los avisos o los que no necesite. Con los recordatorios apagados, desde Inicio puede escribirle a cada cliente a mano con el texto ya armado.

Mientras el número no esté vinculado no se programa ningún mensaje, y la página de reservas no promete confirmación por WhatsApp.

Cómo se ve cada mensaje de un turno:

- **Logo del negocio.** `/api/logo/<id>/cuadrado.jpg` (y `mini.jpg`, `banner.jpg`) arma un JPEG con el logo y los colores del negocio. Cuando WhatsApp, Telegram o Facebook piden la vista previa de `/<id>`, `/<id>/turno/...` o `/<id>/mapa`, `vercel.json` los manda a la API, que les contesta con el nombre y ese logo (`api/vistas.js`). Las personas ven la web de siempre. Un negocio sin logo sigue mostrando la imagen de Sa-Turno.
- **Cómo llegar.** Debajo de la dirección va `https://tu-dominio/<id>/mapa`. En Android abre la app de Google Maps con la dirección ya buscada (y deja un botón por si el teléfono no la abre solo); en iPhone y en la compu redirige a Google Maps.
- **Botón con el nombre del negocio.** Por la API de Meta, dentro de las 24 h, la confirmación, los recordatorios, el cambio y la cancelación salen con el logo arriba y un botón con el nombre del negocio en lugar del link largo. WhatsApp acepta hasta 20 letras en el botón: si el nombre es más largo se corta en una palabra entera (LA ESQUINA Barbershop queda LA ESQUINA). Si Meta rechaza el botón, el mensaje sale como texto con el link. Fuera de las 24 h sale la plantilla aprobada, con el link en el texto. Por WhatsApp Web el link queda en el texto, porque ahí no hay botones, pero la vista previa lleva el nombre y el logo del negocio.

## Asistente con Gemini

En el plan Pro (y en la prueba) cada negocio puede prender un asistente que contesta su WhatsApp con Gemini: busca horarios libres, reserva, cambia y cancela turnos, confirma la asistencia cuando el cliente contesta un recordatorio y responde precios y preguntas con los datos del negocio. Escucha audios y mira fotos. Lo que no sabe se lo pasa a una persona.

Se configura en Panel › WhatsApp › **Asistente**:

1. El dueño saca una clave en [aistudio.google.com/apikey](https://aistudio.google.com/apikey) con la cuenta de Google del negocio y la pega. La API la prueba contra Gemini y la guarda cifrada en `negocios/<id>/privado/gemini`; el navegador nunca la vuelve a ver. Lo que cobra Google por usarla le llega al negocio.
2. Elige cómo se presenta, el tono, instrucciones, preguntas frecuentes, el modelo y, si quiere, un WhatsApp donde avisarle cuando una charla necesita a una persona. Todo queda en `negocios/<id>/ajustes/agente`.
3. Lo prueba en **Probalo acá**, que usa la misma lógica sin guardar turnos ni mandar mensajes, y lo prende.

En **Chats** se ven las charlas (`negocios/<id>/conversaciones/<teléfono>` y sus `mensajes`). Las que el asistente pasó a una persona aparecen marcadas y suman a la insignia de WhatsApp. **Atenderla yo** o responder desde ahí calla al asistente en esa charla por 12 horas; **Que siga el asistente** se la devuelve.

### Borrar lo que se acumula

Desde el panel se borran los mensajes de **Enviados**, los **Chats** y los turnos cancelados de la Agenda: de a uno, los que ya pasaron o todos. Lo hace `borrarRegistros` (reglas en `compartido/limpieza.js`), solo para el equipo del negocio, y no se puede deshacer.

- Los mensajes programados no se borran: todavía tienen que salir.
- De un chat borrado queda, sin nada de lo que hablaron, la hora del último mensaje mientras dure la ventana de 24 h de Meta, y que lo atiende una persona mientras duren sus 12 horas.
- Un turno cancelado que dejó plata en la caja no se borra, para no cambiar los ingresos. Los demás dejan de contar en los cancelados de Reportes.

Cómo se cuida que no invente:

- Reserva, cambia y cancela solo a través de `compartido/reservas.js`, con las mismas reglas, topes y transacciones que la página. Solo toca los turnos del número que escribe.
- Los horarios salen de una herramienta que mira la agenda real. Si en la respuesta aparece un horario o un precio que no salió de ahí, o dice que reservó sin haberlo hecho, se le pide que lo corrija; si insiste, contesta que lo revisa con el equipo y pasa la charla a una persona.
- Si Gemini falla, o el asistente está apagado, contesta lo de siempre: la reserva por pasos en WhatsApp Web o la respuesta automática con el link en Meta. El último error se ve en el panel.

La lógica está en `compartido/agente.js` (la usan la API y el servicio de WhatsApp Web) y la llamada a Gemini en `compartido/gemini.js`, con los modelos que se ofrecen en el panel. Funciona con la API de Vercel y con `whatsapp-web`; el camino de Cloud Functions (`VITE_CLOUD_FUNCTIONS=1`) no lo trae.

## Seña por transferencia

En el plan Pro (y en la prueba) el negocio puede pedir la seña o el turno completo por transferencia a su alias, CBU o CVU, sin conectar ninguna cuenta. Se configura en Panel › Mi negocio › **Señas**: los datos de la cuenta, cuánto se pide y cuánto tiempo se guarda el horario (de 1 a 24 horas, nunca más allá de la hora del turno).

- Al reservar, el horario queda apartado y el cliente pasa a la página de su turno, con el alias y el monto para copiar. Todavía no hay turno ni sale ningún mensaje.
- Cuando toca **Ya transferí** (`avisarTransferencia`), o se lo dice al asistente de WhatsApp, el negocio recibe el aviso y el horario queda guardado hasta que lo revise. Si se le había vencido el plazo, lo recupera siempre que siga libre.
- El negocio ve la espera en el Inicio y en la Agenda. Con **Me llegó, confirmar** (`confirmarTransferencia`) se crea el turno, la seña entra en la caja y recién ahí sale la confirmación por WhatsApp. Con **No llegó, liberar** se suelta el horario sin mandar nada.
- El asistente aparta el horario, pasa los datos y manda el alias en un mensaje aparte para copiarlo de un toque. Mientras falte la confirmación del negocio no puede decir que el turno está reservado.
- Si el turno se cancela, la devolución la hace el negocio a mano.

El panel lee las esperas de `negocios/<id>/ajustes/transferencias`, que escribe el servidor en la misma transacción que el apartado. No hace falta publicar reglas nuevas.

## Seña con Mercado Pago

En el plan Pro (y en la prueba) el negocio puede pedir una seña o el turno completo al reservar. La plata va directo a la cuenta de Mercado Pago del negocio: Sa-Turno no cobra nada en el medio. Se configura en Panel › Mi negocio › **Señas**: porcentaje del precio o monto fijo, y si se devuelve cuando el cliente cancela a tiempo.

Cómo funciona:

- Al reservar, el horario queda apartado 20 minutos (`negocios/<id>/apartados/<turno>`) y el cliente va a Checkout Pro, que vence a los 15. Solo se aceptan tarjeta y dinero en cuenta, que se acreditan en el momento.
- Mercado Pago avisa el pago en `/api/mercadopago/aviso`. La API vuelve a leer el pago con el token del negocio, controla el monto y recién ahí crea el turno, con la seña en `adelanto`, y manda la confirmación por WhatsApp con la línea "Seña pagada". Si el cliente vuelve antes que el aviso, la página del turno lo confirma con el número de pago.
- Si no paga, el horario se libera solo: un apartado vencido no ocupa lugar y `/api/avisos` lo limpia. Si paga tarde y el horario ya es de otro, se le devuelve todo.
- Al cancelar a tiempo desde su link, se le devuelve si el negocio lo eligió. Cuando cancela el negocio, elige en cada turno. En la caja, la seña cuenta como cobro por Mercado Pago y **Cobrar** propone lo que falta.
- La caja, los reportes y los ingresos del Inicio cuentan lo que llegó a la cuenta (`neto`, el `net_received_amount` del pago). Lo que le falta pagar al cliente se calcula sobre lo que pagó (`monto`). A los pagos anteriores se les completa el neto al abrir el panel (`completarNetos`), y en el detalle del turno se puede corregir a mano (`corregirNeto`).
- Con la cuenta conectada, en **Señas** se puede prender **Aumentar un 10 % todos los precios** (`cobros.recargo`) para compensar las comisiones. No modifica los precios cargados en Servicios: se suma al mostrarlos y al reservar, y deja de aplicarse al pasar a transferencia o desconectar la cuenta. Los turnos ya reservados no cambian.
- Los turnos que carga el negocio desde el panel no piden seña. El asistente de WhatsApp manda el link de pago y la confirmación llega cuando se acredita.

Una vez, para la plataforma (para que cada negocio conecte su cuenta en dos toques):

1. En [mercadopago.com.ar/developers](https://www.mercadopago.com.ar/developers/panel/app) creá una aplicación de pagos online con Checkout Pro, con la cuenta de Sa-Turno.
2. En la configuración de la app poné como URL de redireccionamiento `https://tu-dominio/api/mercadopago/vuelta`.
3. Cargá en Vercel `MP_CLIENT_ID` (el Client ID) y `MP_CLIENT_SECRET` (el Client Secret, marcado como sensible). En el servicio de WhatsApp Web van las mismas, junto con `APP_URL`.

Sin esas variables, el panel le pide a cada negocio su Access Token de producción (empieza con `APP_USR-`). Los tokens se guardan cifrados con `CLAVE_CIFRADO` en `negocios/<id>/privado/mercadopago` y los de la conexión con la cuenta se renuevan solos antes de vencer. Mercado Pago cobra su comisión por cada pago según su tabla.

La lógica está en `compartido/cobros.js` (cuánto se cobra), `compartido/reservas.js` (apartar, confirmar, devolver) y `compartido/mercadopago.js` (la API de Mercado Pago). Funciona con la API de Vercel y con `whatsapp-web`; con Cloud Functions (`VITE_CLOUD_FUNCTIONS=1`) un negocio con seña no puede tomar reservas online, así que dejala apagada.

## WhatsApp con la API oficial (`via: "meta"`)

Es la vía que Meta aprueba: no bloquea el número. Cada negocio usa su propia cuenta de WhatsApp Business y la conecta desde Panel › WhatsApp › **API oficial de Meta**; quien administra Sa-Turno arma una sola app de Meta para todos.

Una vez, para la plataforma:

1. En developers.facebook.com creá una app de tipo Empresa y agregale WhatsApp. La clave secreta de la app va en `META_APP_SECRET` y un texto inventado en `META_VERIFY_TOKEN`.
2. En WhatsApp › Configuración poné como URL de devolución de llamada `https://tu-dominio/api/whatsapp`, con el mismo texto de `META_VERIFY_TOKEN`, y suscribí los campos `messages`, `smb_message_echoes` y `account_update`.
3. Cargá `CRON_SECRET` (16 caracteres al azar o más). Vercel Schedules llama a `/api/avisos` cada 15 minutos con ese secreto para mandar los recordatorios y reintentar lo que falló (`schedules` en `vercel.json`). En el plan Hobby cada llamada puede correrse hasta 15 minutos.

### El mismo número en el celular y en la API

Meta lo llama coexistencia: el dueño sigue usando su línea en la app WhatsApp Business y el turnero manda los avisos y contesta desde ese mismo número. Con esto configurado, en el panel aparece el botón **Conectar mi WhatsApp Business** y nadie copia identificadores ni tokens.

Una vez, para la plataforma:

1. En la app de Meta, verificá el negocio y pedí ser Proveedor de tecnología (Tech Provider).
2. Pasá la revisión de la app con acceso avanzado a `whatsapp_business_messaging` y `whatsapp_business_management`. Hasta entonces el botón solo sirve con cuentas que tengan un rol en la app.
3. Agregá **Inicio de sesión con Facebook para empresas**, creá una configuración de registro insertado de WhatsApp con esos dos permisos y un token que no venza, y sumá el dominio de la web a los dominios permitidos del SDK de JavaScript.
4. En Vercel cargá `META_APP_ID` (el identificador de la app) y `META_CONFIG_ID` (el de la configuración). No son secretos.

Qué hace el turnero:

- Si el dueño contesta desde el celular, el mensaje queda en Chats y el asistente deja esa charla por 12 horas. Un mensaje que sale a menos de 4 segundos del que mandó el cliente se toma como la bienvenida o el aviso de ausencia de la app y no frena al asistente. Conviene apagarlos.
- Si le escribe a alguien que nunca le escribió al negocio, se guarda el número (para que el asistente no se meta) pero no el texto.
- No pide los contactos ni el historial del celular.
- A los contactos de Panel › WhatsApp › Asistente › **A quién no le contesta** no les responde ni guarda lo que escriben. Está en `negocios/<id>/ajustes/ignorados`, vale también con código QR y no frena los avisos de sus turnos.
- Si el dueño desconecta el número desde la app, el panel lo avisa y dejan de salir los mensajes. No hay que llamar a `/register` con estos números: los saca del celular.

### Con los datos a mano

Para cada negocio, desde su panel:

1. Suma su número a una cuenta de WhatsApp Business y, en business.facebook.com › Usuarios del sistema, crea uno con la app y la cuenta asignadas y genera un token que no venza, con `whatsapp_business_messaging` y `whatsapp_business_management`.
2. Carga el identificador del número, el de la cuenta y el token. La API los prueba, suscribe la cuenta a la app y guarda el token cifrado en `negocios/<id>/privado/meta`. Si Meta manda los mensajes a otra dirección, o el token vence o falla, el panel lo avisa.
3. Crea las plantillas que aparecen en esa pantalla, con categoría Utilidad, idioma Español (ARG) y el texto tal cual.

Si el cliente escribió en las últimas 24 h el mensaje sale con el botón (o como texto normal). Si no, sale con plantilla. Meta cobra cada mensaje según su tabla de precios. Para volver al código QR está **Con código QR › Pasar a código QR**: borra el token y los mensajes pendientes pasan a `whatsapp-web`.

Con Cloud Functions sigue andando como antes: un token para todos en el secreto `META_TOKEN` y el webhook en la function `webhookWhatsApp`, sin asistente.

## WhatsApp Web (`via: "web"`)

Corre en una compu o servidor que quede prendido, no en Firebase.

```
cd whatsapp-web
npm install
cp .env.ejemplo .env
npm start
```

Con `NEGOCIOS=*` atiende a todos los turneros, incluidos los que se creen después; también acepta una lista de ids. Necesita la misma clave de cuenta de servicio y, para el asistente con Gemini, la misma `CLAVE_CIFRADO` que la API. `ESPERA_ANTES_DE_RESPONDER_MS` (5 segundos por defecto) es lo que espera el asistente por si la persona manda varios mensajes seguidos. Para vincular un número, en Panel › WhatsApp se toca **Generar código QR** y se escanea. También hay un `Dockerfile`: construilo desde la raíz del repo con `docker build -f whatsapp-web/Dockerfile .`.

Si el negocio tiene el asistente prendido, contesta él. Si no, cuando alguien escribe *turno*, el chat le hace elegir servicio, persona, día y horario con mensajes y con *cancelar* anula el suyo. Las reglas son las mismas que usa la web (`compartido/reservas.js`) pero corren en esta máquina, así que esto funciona en el plan gratis de Firebase (Spark), sin publicar las Cloud Functions. La conversación está en `whatsapp-web/src/conversacion.js`.

Funciona con WhatsApp y con WhatsApp Business, con la misma línea del celular. Si el dueño contesta desde ahí, el asistente deja esa charla por 12 horas (necesita `CLAVE_CIFRADO`).

No es una vía oficial: WhatsApp puede bloquear el número si detecta envíos masivos. Conviene un número dedicado y usarlo solo con clientes que reservan o escriben.

## Cómo funciona por dentro

- Cada turno ocupa bloques de 15 minutos en `ocupados/` con un id fijo por persona, día y hora. La reserva corre en una transacción que crea esos documentos: si dos personas tocan Reservar a la vez, la segunda falla y se le pide otro horario.
- Los mensajes se guardan en `mensajes/` con la hora en que tienen que salir. Si un envío falla se reintenta solo a los 1, 5, 15, 30 y 60 minutos. Después queda como fallido y se puede reintentar desde el panel.
- Si el turno cambia o se cancela, los recordatorios pendientes se anulan y se programan de nuevo.
