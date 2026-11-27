# Congrega

App móvil multi-tenant para congregaciones: comunicados, peticiones de oración y gestión de membresía.
Un solo código (React Native + Expo + TypeScript) produce **la misma interfaz y el mismo comportamiento en iOS y Android**.

## Probarla

Requisitos: Node 20 o superior. Para el emulador de Android: Android Studio (trae el SDK y un JDK 17+).

```bash
npm install
npx expo start
```

- **Expo Go en el emulador de Android:** con el emulador abierto (`adb devices` debe listarlo), presiona `a` en la terminal. Expo instala Expo Go solo y abre Congrega.
- **Expo Go en un teléfono:** instala Expo Go desde la tienda (debe ser la versión que soporta SDK 58) y escanea el QR. El teléfono y la computadora deben estar en la misma red; si no conecta, usa `npx expo start --tunnel`.
- **APK de depuración en el emulador (sin Expo Go):** `npx expo run:android` (genera `android/`, compila con Gradle e instala).
- **Navegador:** `npx expo start --web` (se muestra dentro de un marco de teléfono).

En Windows, `setup-y-correr.bat` configura `JAVA_HOME` y `ANDROID_HOME` y lanza `npx expo run:android`.
Si PowerShell dice que la ejecución de scripts está deshabilitada, usa `cmd` o ejecuta
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

Expo Go sirve para probar todo menos las notificaciones push reales, que necesitan una *development build*.

## Backend (Supabase)

La app no guarda datos locales: todo vive en Supabase (Auth, Postgres con RLS, Storage, Realtime, Edge Functions).
La URL y la clave pública (`sb_publishable_…`) están en `src/lib/supabase.ts` (o en `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_KEY`).
**Nunca pongas la clave `sb_secret_…` ni la `service_role` en la app**: solo viven en el servidor.

### Crear tu primera congregación y administrador
En Supabase → SQL Editor:

```sql
select crear_congregacion('Nombre de la iglesia', 'Ciudad', 'ABC123', 'Nombre Apellido', '99990001', 'una-contraseña');
```

El código (6 caracteres) es el que compartirás con tus miembros. Con ese teléfono y contraseña entras como administrador;
los demás se registran desde la app con el código y tú los aceptas en el **Centro de aprobación** (Perfil o la tarjeta "por revisar" de Inicio).

## Qué incluye

- **Acceso**: código de congregación (6 casillas) → Ingresar / Registrarse → pantalla "Tu solicitud está en revisión".
- **Inicio (comunicados)**: tarjetas con autor, hora, título, texto, galería de hasta 3 imágenes (1, 2 o 3 en mosaico), "Me gusta" y "Leído". Botón flotante "Nuevo comunicado" para Admin/Líder.
- **Oración**: pestañas "Todas las peticiones" / "Mis peticiones" (con estado), "Anónimo" o nombre, botón **Estoy orando** (enciende una vela y suma al contador), hoja "Nueva petición" con interruptor de anonimato.
- **Eventos** (todos): calendario con Próximos y Pasados; cada miembro confirma "Asistiré". Líderes y Admin crean, editan y eliminan eventos (el líder solo los suyos) y ven quién asistirá. Avisa por push al crear o reprogramar y recuerda unas 24 h antes a quienes confirmaron (migración `20261123_eventos.sql`; la hora de los avisos usa America/Tegucigalpa).
- **Eventos semanales**: pestaña "Semanales" con los horarios fijos (cultos, reuniones): día de la semana + hora, sin notificaciones ni confirmación. Los mismos permisos que los eventos.
- **Grupos y ministerios** (migración `20261125_grupos.sql`; migración `20261125_aviso_grupo.sql`; la función `push` v8 avisa solo a los integrantes): el administrador crea grupos (jóvenes, alabanza, células…), nombra líderes (personas con nivel Líder) y asigna integrantes; el líder del grupo también agrega y quita integrantes. Un grupo tiene comunicados, eventos con fecha y horarios fijos propios que solo ven sus integrantes y el administrador; las notificaciones van solo al grupo. Quien es agregado a un grupo recibe un aviso ("Te agregaron a un grupo"), y otro distinto si lo nombran líder ("Eres líder de un grupo"). **Cargos del grupo** (migración `20261125_cargos_grupo.sql`): el administrador o el líder del grupo crea cargos (baterista, pianista, sonido…) y los asigna a los integrantes; una persona puede tener varios cargos y un cargo varias personas. Todos los integrantes ven los cargos junto al nombre. Se llega desde la tesela de Inicio o desde Perfil. Al eliminar un grupo se eliminan también sus comunicados, eventos y horarios.
- **Tarjetas tipo publicación**: comunicados y peticiones comparten estructura (avatar, nombre y rol, etiqueta "Fijado", menú ⋯ arriba; título, texto y fotos; abajo solo íconos con contador: corazón, ojo de "visto" y manos orando, vacías o rellenas). Tocar cualquier parte de la tarjeta abre el detalle, donde está el vencimiento. El ojo cuenta como visto automáticamente al abrir el comunicado.
- **Adjuntos y detalle**: un evento puede llevar hasta 3 imágenes; la tarjeta solo dice "N adjuntos" y las fotos se ven al abrirlo. Los comunicados también se abren (la tarjeta no cambia): foto(s) en grande con carrusel y texto completo; tocar una foto abre el visor con zoom. Migración `20261124_eventos_semanales_imagenes.sql` (la función `purgar-imagenes` limpia también las imágenes de eventos).
- **Centro de aprobación** (Admin/Líder; ya no está en el dock: se abre desde Perfil o desde Inicio, y el número de pendientes aparece sobre el icono de Perfil): "Accesos" (miembros pendientes: Aceptar / Rechazar; el Admin elige Miembro o Líder) y "Contenido" (borradores de comunicados y peticiones por moderar, con botón **Editar**).
- **Miembros** (solo Admin): lista con búsqueda y filtros (Todos / Liderazgo / Suspendidos). Al tocar a alguien: editar nombre y teléfono, cambiar su nivel (Miembro / Líder / Admin), restablecer su contraseña (se muestra una temporal una sola vez), suspender o reactivar el acceso y eliminarlo de la congregación.
- **Editar y eliminar** (menú ⋯ en cada tarjeta): el Admin sobre cualquier comunicado o petición; el Líder sobre sus propios comunicados; el autor sobre su petición (editarla mientras está pendiente, eliminarla siempre). Siempre con confirmación.
- **Imágenes ampliables**: tocar cualquier imagen la abre a pantalla completa; pellizco o doble toque para acercar (hasta 4×), arrastrar para moverse, deslizar de lado para ver las otras, deslizar hacia abajo para cerrar.
- **Caducidad automática**: cada comunicado se publica con una duración (1 día, 3 días, 1 semana, 2 semanas, 1 mes o **Permanente**) y cada petición con una de 3 días a 1 mes (**nunca permanente**). Se cuenta desde la publicación o aprobación, y se elimina sola; no depende de ningún administrador. Las tarjetas muestran "Se elimina en N días" y se ponen ámbar cuando falta menos de un día.
- **Perfil**: código de invitación, uso del plan gratis (50 miembros, 10 comunicados/mes, 15 peticiones/mes), tema Automático / Claro / Oscuro.
- **Límites freemium** aplicados en la app y en la base de datos. Borrar o vencer no devuelve cupo: el uso del mes cuenta lo ya publicado.
- **Compresión de imágenes en el teléfono** (ancho máx. 1280 px, JPEG 70 %) con `expo-image-manipulator`.

## Diseño

- Titulares editoriales con dos pesos (ligero + negrita), como en tus referencias. Tipografías: Bricolage Grotesque (títulos) y Figtree (lectura).
- Claro: fondo `#F8F9FA`, acento índigo `#6366F1`, teselas pastel (lila, menta, mantequilla, durazno, cielo), verde suave para aprobaciones.
- Oscuro: grafito azulado, acento periwinkle y mantequilla como luz de vela.
- Barra inferior flotante en píldora, botón flotante al alcance del pulgar, tarjetas de 24 px, controles de 16 px.
- Sombras con `boxShadow` y componentes propios (interruptor, hoja inferior, selector) para que iOS y Android se vean idénticos.
- Ilustraciones de los comunicados de ejemplo generadas en código (SVG), sin imágenes descargadas.

## Animaciones

Todo el movimiento vive en `src/ui/Motion.tsx` y usa `Animated` con driver nativo, así que se ve igual en iOS y Android.

- **Dock:** la píldora se desliza entre secciones, la pestaña que sale se encoge, la que entra se expande y su etiqueta se despliega. Una sola variable controla todo, así que el movimiento es continuo aunque toques otra pestaña a mitad de camino.
- **Cambio de sección:** la pantalla nueva entra por el lado hacia el que se mueve el dock y la anterior sale hacia el contrario.
- **Entradas:** cada pantalla presenta sus bloques en cascada una sola vez al abrirse; los números de las teselas cuentan hasta su valor y las barras de uso se llenan.
- **Al tocar:** botones, tarjetas y pestañas se hunden con rebote; el corazón y el check rebotan; el selector tiene una píldora que se desliza.
- **Oración:** "Estoy orando" enciende una vela con onda de luz y vibración leve, y la llama sigue parpadeando mientras esté encendida.
- **Hojas:** suben con resorte y se cierran arrastrándolas hacia abajo.
- **Listas:** al aceptar, rechazar, publicar o descartar, las tarjetas vecinas se acomodan deslizándose.
- **Acceso:** el código y el login se deslizan entre sí, las casillas rebotan al escribir y el formulario se sacude si hay un error.
- **Parallax:** el titular de cada pantalla se desvanece y se encoge al hacer scroll.

Pendiente: respetar el ajuste "Reducir movimiento" del sistema.

## Estructura

```
App.tsx                      raíz: fuentes, tema, estado, marco de teléfono en web
src/theme.tsx                paletas clara/oscura, tipografía, radios, sombras
src/ui/                      Txt, Icon, Art (ilustraciones + galería), Controls, Cards, Chrome (tab bar, FAB, hoja, aviso), Expiry (etiqueta y selector de duración), Overlays (confirmación, menú ⋯, visor de imágenes)
src/lib/supabase.ts          cliente de Supabase
src/data/                    types, store (capa de datos sobre Supabase), format
src/screens/                 Access, Pending, Feed, Prayer, Review, Members, Profile, Sheets, Main, menus
supabase/schema.sql          tablas, RLS, límites, triggers de push, bucket de imágenes
supabase/migrations/         ajustes: RPCs de la app, permisos, realtime, crear_congregacion
supabase/functions/registrar/  alta de miembros (server-side)
supabase/functions/push/     Edge Function que envía las notificaciones por FCM
supabase/functions/admin-miembros/   acciones del Admin sobre miembros (contraseña, teléfono, suspender, eliminar)
supabase/functions/purgar-imagenes/  borra del Storage las imágenes de comunicados vencidos o eliminados
```

## Cómo se conecta

| Función del store | Supabase |
|---|---|
| `checkCode` | `rpc('validar_codigo')` |
| `login` | `auth.signInWithPassword({ email: '<tel>.<código>@congrega.app', password })` |
| `register` | Edge Function `registrar` (valida el código, crea el usuario y su perfil `pendiente`) y luego inicia sesión |
| `approveUser` / `rejectUser` | `update perfiles` (RLS + trigger: el líder solo acepta o rechaza; el admin además fija el nivel) |
| `createAnnouncement` / `updateAnnouncement` / `publishDraft` | insert/update en `comunicados`; las imágenes se suben a Storage (`comunicados/<congregación>/<id>/…`). `expira_en` lo calcula un trigger |
| `deleteAnnouncement` / `deletePrayer` / `discardDraft` | update `eliminado_en` (borrado lógico; borrar o vencer no devuelve cupo del plan) |
| `toggleLike` / `toggleRead` | insert/delete en `comunicado_likes` / `comunicado_lecturas` |
| `createPrayer` / `updatePrayer` / `moderatePrayer` | insert/update en `peticiones` |
| `togglePraying` | insert/delete en `peticion_oraciones`; el conteo llega por la vista `peticiones_publicas`, que oculta al autor anónimo |
| `updateUser` / `resetPassword` / `setSuspended` / `removeUser` | Edge Function `admin-miembros` (solo administradores, solo su congregación) |
| uso del plan | `rpc('mi_uso')` |

Los cambios llegan en vivo (Realtime) y la app consulta cada 20 s y al volver a primer plano.

**Seguridad.** Todo permiso está en la base: RLS por `congregacion_id`, triggers `proteger_perfil` / `proteger_peticion`, límites del plan en `validar_limites`.
Los miembros no leen la tabla `peticiones` (solo la vista), para que nadie pueda ver quién escribió una petición anónima.
Avisos del linter de Supabase que son intencionales: la vista `peticiones_publicas` es `security definer` (así oculta al autor), `validar_codigo` es pública (se usa antes de iniciar sesión) y las funciones auxiliares de RLS son ejecutables por usuarios con sesión.

**Esquema.** `supabase/schema.sql` + `supabase/migrations/20261115_ajustes_cliente.sql` (en ese orden) reproducen la base en un proyecto nuevo.
Funciones: `supabase functions deploy registrar admin-miembros --no-verify-jwt` (ambas validan por su cuenta) y, opcional, `purgar-imagenes`.

## Notificaciones push (FCM)

Tres eventos: usuario aprobado (individual), comunicado publicado y petición aprobada (a toda la congregación, menos el autor).

**Cómo funciona.** Un trigger de la base llama a la Edge Function `push` (con un secreto compartido que vive en Vault, nadie lo copia a mano).
La función busca los tokens de los destinatarios y los envía: **Android** por FCM HTTP v1 (token nativo de FCM), **iOS** por Expo Push (`ExponentPushToken[...]`).
La app guarda su token en `perfiles.fcm_token` al iniciar sesión (también estando "pendiente", para recibir el aviso de aprobación) y lo borra al cerrar sesión.
Tokens vencidos se limpian solos. Un dispositivo por cuenta: el último que inicia sesión recibe los avisos.

**Lo que ya está hecho:** `google-services.json` y `GoogleService-Info.plist` en la raíz, referenciados en `app.json`; plugin `expo-notifications`; función `push` desplegada; triggers conectados.

**Lo que falta (una sola vez):**
1. Firebase → Configuración del proyecto → Cuentas de servicio → *Generar nueva clave privada* (descarga un `.json`).
2. Supabase → Edge Functions → Secrets → nuevo secreto `FCM_SERVICE_ACCOUNT` con **todo el contenido** de ese `.json`.
3. Compilar una *development build* (las push no funcionan en Expo Go):
   ```
   npx expo prebuild --platform android --clean
   npx expo run:android
   ```
4. Probar: entra con una cuenta, acepta el permiso de notificaciones y comprueba que su fila en `perfiles` tiene `fcm_token`. Publica un comunicado con otra cuenta y llega el aviso.

**iOS** (cuando llegue el momento): sube la llave APNs (`.p8`) en Firebase y en EAS, ejecuta `eas init` (agrega `extra.eas.projectId` a `app.json`) y compila con `eas build --platform ios`.
Mientras no haya `projectId`, iOS simplemente no registra token y la app funciona igual.

## Publicar

```bash
npm install -g eas-cli
eas build:configure
eas build --platform all
eas submit
```

## Decisiones y pendientes

- **Super Admin** (alta de congregaciones, planes, suspensión): el esquema lo soporta (`super_admins`, `congregaciones.activa`, `plan`), pero no tiene pantalla en la app. Lo natural es un panel web aparte o el dashboard de Supabase.
- **Borradores**: el documento dice que Admin/Líder publican de inmediato, y el diseño pide "borradores pendientes". La app permite ambos: "Publicar" o "Guardar borrador" (que luego se publica o descarta en el Centro de aprobación).
- **Un teléfono = una cuenta por congregación.**
- **Caducidad:** el reloj empieza al publicar (comunicados) o al aprobar (peticiones); un borrador no caduca. Cambiar la duración de algo ya publicado recalcula desde su fecha original.
- **Eliminar a un miembro** no borra su historia: se bloquea su acceso y se conserva la autoría de lo que publicó; su teléfono queda libre para volver a registrarse.
- Pendiente de producto: historial de notificaciones, recuperar contraseña, ícono y splash definitivos.


## Publicar en las tiendas

1. Antes de construir, edita `src/lib/legal.ts`: pon un correo real en `SOPORTE_EMAIL` y el nombre de quien opera la app en `RESPONSABLE`. Haz revisar los textos por un abogado.
2. Genera las páginas web de privacidad y términos y súbelas a un hosting estático: `node --experimental-strip-types scripts/build-legal.mts` (crea `legal/`). Esa URL va en las fichas de App Store y Google Play.
3. Builds: `npx eas-cli@latest build --profile production --platform android` (y `ios`). Los perfiles están en `eas.json` (el número de versión sube solo).
4. Notas de revisión para Apple y Google: congregación demo con código `DEMO24`; administrador con teléfono `50499990001` y contraseña `Revision-Demo-2026`. Explica que el plan Premium se contrata con la organización fuera de la app y que ningún miembro paga dentro de ella.
5. La congregación demo tiene contenido de ejemplo que caduca a los 30 días: vuelve a publicar un comunicado antes de enviar a revisión.
