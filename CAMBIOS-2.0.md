# Congrega 2.0 (versión oficial)

Esta es la versión oficial desde el 26 nov 2026 (dock: Inicio · Comunidad · Calendario · Perfil, con Administrar). La anterior quedó como respaldo en `congrega-v1-respaldo`.
Usa el mismo Supabase. Las migraciones de escala y privacidad (20261126_*) ya están aplicadas.

## Qué cambia
- **Dock de 4 pestañas:** Inicio · Comunidad · Calendario · Perfil.
  - Comunidad: interruptor Oración / Grupos (el grupo abierto muestra comunicados, eventos, integrantes y cargos).
  - Calendario: lo que era Eventos (con horarios fijos).
- **Administrar** (solo líderes y administrador), dentro de Perfil: Centro de aprobación, Miembros, Grupos y cargos, código de invitación y uso del plan.
- **Perfil:** botón arriba a la derecha con Claro / Oscuro / Sistema (la elección se recuerda). Orden: datos → Administrar → Cerrar sesión → Ayuda y privacidad → "Eliminar mi cuenta" (solo texto, al final y apartado).

## Estética
Conserva el diseño de la versión oficial (índigo, Bricolage + Figtree, pasteles). La variante con la estética azul de la referencia de viajes está guardada aparte en `congrega-v2-azul`.

## Escala (26 nov 2026)
- Comunicados: solo los últimos 100 (+ fijados) y conteos de "me gusta"/lecturas vía `comunicado_stats` (ya no baja la lista de personas).
- Perfiles: se piden columnas explícitas, sin `fcm_token`. Cuando todos los celulares usen esta versión, aplicar `supabase/migrations/20261126_ocultar_token_NO_APLICAR_AUN.sql`.
- Tiempo real solo de MI congregación (comunicados, peticiones, perfiles); consulta periódica cada 60 s y solo con la app abierta.
- Teléfonos: los perfiles se piden con `perfiles_visibles()`; solo líderes y administradores ven teléfonos ajenos (cada quien ve el suyo). La protección completa (y ocultar el token) se activa al aplicar `20261126_ocultar_token_NO_APLICAR_AUN.sql`, cuando todos usen la V2.
- Tiempo real: ya no escucha `perfiles`; altas y cambios de miembros llegan con la consulta de 60 s y los avisos push.
- Contraseña temporal: al restablecerla (Miembros o portal del dueño), el servidor marca `app_metadata.clave_temporal`; al ingresar con ella la app muestra `ChangePasswordScreen` y no deja avanzar hasta crear una contraseña propia (`changePassword` → `clave_cambiada()`).
- Perfil → Seguridad → "Cambiar mi contraseña" (pide la actual y la nueva dos veces).
- Contraseña temporal: el cuadro ahora muestra la clave seleccionable con botones "Copiar contraseña" y "Enviar por WhatsApp" (usa `expo-clipboard`, módulo nativo nuevo: requiere un build nuevo).

## Prueba de 14 días y suscripción mensual (27 nov 2026)
- Toda congregación nueva nace en premium con vencimiento a 14 días (`en_prueba = true`).
- 3 días antes de terminar la prueba (5 si es una suscripción pagada) los administradores reciben un push y un aviso en Inicio.
- Al vencer, la app se bloquea por completo para toda la congregación (pantalla «Tu prueba terminó»); ya no existen el plan gratis, la gracia de 10 días ni el modo solo lectura. El contenido se conserva.
- Registrar un pago en el portal desbloquea y arranca la suscripción; la prueba restante no se suma.
- `registrar` rechaza altas en congregaciones sin suscripción. Portal y textos legales actualizados.
- Migración: `20261127_prueba_14_dias.sql` (ya aplicada).

## Organización (28 nov 2026)
- Inicio: guía «Pon en marcha tu congregación» para el administrador (invitar, primer comunicado, evento, grupo); desaparece al completarla. Tarjeta «Próximo evento» con «Asistiré».
- Administrar: «Invitar por WhatsApp» y «Copiar» el código de invitación.
- Detalle del comunicado: «Leído por X de Y» (líderes y administradores).
- Perfil: «Mi cuenta» reúne contraseña, apariencia, bloqueados y cerrar sesión.

## Estética (28 nov 2026)
- Estados vacíos con círculo de color, icono y botón de acción (Inicio, Calendario, Peticiones, Grupos).
- Esqueletos de carga en Inicio mientras llegan los comunicados (ya no parpadea «Aún no hay comunicados»).
- Deslizar hacia abajo para actualizar en Inicio, Calendario, Peticiones y Grupos.

## Paquetes (28 nov 2026)
- Cuatro paquetes por tamaño, con todas las funciones en todos: **Vela** (hasta 50 miembros, US$ 8/mes), **Antorcha** (hasta 150, US$ 15), **Faro** (hasta 400, US$ 30) y **Sol** (más de 400, desde US$ 50). Prepago: 6 meses pagan 5, 12 meses pagan 10.
- Excederse del límite nunca bloquea: se avisa al administrador (Inicio y Administrar) y el portal sugiere el paquete adecuado.
- Administrar: tarjeta «Tu paquete» con medidor de miembros, precio y estado (reemplaza el uso del plan gratis).
- Portal: selector de paquete al registrar un pago (monto automático en USD, editable), paquete visible en la ficha y aviso si se supera.
- Migración: `20261128_paquetes.sql` (ya aplicada). Nuevas congregaciones empiezan en Vela.
- Portal: botones «1 mes / 6 meses / 12 meses» copian un mensaje con el enlace de pago de PayPal del paquete. Migración `20261128_enlaces_paypal.sql` (aplicada).

## Cambio de paquete e Inicio (28 nov 2026)
- Administrar: «Cambiar de paquete» muestra Vela, Antorcha, Faro y Sol con límite y precio; el actual va marcado y el recomendado (si se superó el límite) destacado. Cada uno abre WhatsApp con la solicitud ya escrita. Número destino en `src/lib/plans.ts` (`SOPORTE_WHATSAPP`).
- Inicio: encabezados «Próximo evento» (con icono de calendario y tarjeta tintada) y «Comunicados» para no confundirlos.
- Inicio: la tarjeta «Próximo evento» se rediseñó con degradado índigo (sin verde), fecha en bloque blanco, hora y lugar con iconos y botón «Confirmar asistencia» en cápsula.
- Cambiar de paquete: selector «1 mes / 6 meses / 12 meses» (6 = 1 gratis, 12 = 2 gratis); los precios de las tarjetas y el mensaje de WhatsApp se ajustan al periodo elegido.
- Eventos en forma de entrada (ticket): fecha a la izquierda (día de la semana, día grande, mes), línea de corte con muescas y datos a la derecha, con «Confirmar asistencia» amarillo a todo el ancho de esa columna. Gris oscuro en modo oscuro y blanco en claro. Aplica al Calendario y a «Próximo evento» en Inicio (reemplaza el degradado).
- Calendario: encabezado «Eventos» sobre la lista; la tarjeta ticket queda limpia (sin descripción ni «personas asistirán»), que ahora se ven solo al abrir el evento.

## Dock anclado (29 nov 2026)
- El dock ya no flota: es una barra oscura pegada al borde inferior (más baja: ~76 px) y el contenido de la app la cubre con las esquinas inferiores redondeadas (redondeo inverso, como la referencia). Conserva la píldora animada. Ya no se reserva espacio debajo del contenido, así que todas las pantallas ganan ~90 px.
- La sección «Calendario» pasa a llamarse «Eventos» (pestaña y encabezado).

## Estética 3 (29 nov 2026)
- Contraste (modo oscuro y claro): superficies oscuras más claras que el fondo, texto tenue más legible, bordes más visibles.
- Avatares con color propio por persona (según el nombre completo) e iniciales blancas.
- Comunicados y Peticiones: la imagen sube bajo el encabezado; las publicaciones fijadas llevan borde y barra de acento. El botón flotante «Nuevo…» usa el amarillo de los tickets.
- Perfil: cabecera oscura con avatar con anillo amarillo, rol, teléfono y congregación; accesos en cuadrícula (Administrar, Apariencia, Contraseña, Bloqueados, Cerrar sesión).
- Administrar: «Tu paquete» como tarjeta protagonista (nombre, precio, medidor de miembros) y accesos en cuadrícula (Aprobación, Miembros, Grupos y cargos).
- Evento abierto: el detalle es un ticket grande (fecha, hora, lugar y «Confirmar asistencia») y, debajo, la lista «Asistirán» con avatares apilados y «Tú, Ana y 3 más». Cambio de privacidad: ahora cualquier miembro de la congregación ve los nombres de quienes asistirán (no los teléfonos); antes solo líderes y administradores. Migración `20261129_asistentes_visibles.sql` (ya aplicada).
- Solicitud en revisión: pasos «Enviada → En revisión → Aprobada» con el paso actual animado.
- Los contadores (me gusta, vistas, oraciones) hacen un pequeño rebote al cambiar.

## Portal: eliminar congregaciones y administradores (29 nov 2026)
- Los administradores no cargaban porque el teléfono está protegido por columna; ahora se leen con funciones del portal (`portal_admins`, `portal_miembros`).
- Cambio de administrador: nombrar a un miembro actual (los administradores actuales pasan a líder o miembro, o siguen), crear una cuenta nueva de administrador, o quitar el nivel a uno (siempre queda al menos uno).
- Eliminar congregación (solo si está suspendida; hay que escribir su nombre): se bloquea el acceso de inmediato y se borra todo a los 30–31 días (cron diario). Se puede restaurar antes. Los pagos se conservan sin datos personales. Respaldo CSV de miembros antes de borrar.
- Una congregación eliminada no deja entrar a nadie. Suspender (activa=false) sigue sin bloquear a quienes ya tienen cuenta: solo impide registros nuevos.
- Migración `20261129_eliminar_congregacion_admins.sql` (ya aplicada).

## Portal v3 (29 nov 2026)
- Limpieza del modelo viejo: sin plan gratis ni gracia; estados Activa / En prueba / Bloqueada / Suspendida; moneda principal USD.
- Resumen: bloque «Negocio» (ingreso mensual, pruebas, conversión, por renovar) y «Para atender hoy» con WhatsApp a un toque (pruebas por terminar, renovaciones, exceso de paquete, bloqueadas, sin actividad).
- Congregaciones: paquete y medidor de miembros por paquete; filtros nuevos; último acceso y último comunicado.
- Cobros: «Cobros del mes» con quién pagó y quién está pendiente. Mensajes de cobro según la situación, con enlace de PayPal.
- Migración `portal_resumen_actividad` (último acceso y último comunicado; ya aplicada). Números de menos de 10 dígitos se asumen de Honduras (504).

## Portal: panel de congregación reorganizado
- Panel más ancho con pestañas: Resumen, Cobros, Administradores y Ajustes (con zona de peligro).
- Dos columnas en pantallas grandes; una sola en móvil. Aviso de bloqueo siempre visible arriba.

## Etapa 2 de la auditoría: rendimiento
- El reloj interno ya no redibuja la app cada 15 s: solo cuando algo vence, un evento termina o cambia la hora de una etiqueta, y no corre en segundo plano.
- Feed y Miembros usan listas virtualizadas (solo dibujan lo visible).
- Las consultas periódicas pasan de cada 60 s a cada 3 min (comunicados y peticiones siguen llegando en vivo); al volver a la app no se repite si hace menos de 30 s.
- Imágenes con `expo-image` (caché en disco y entrada suave); se quita `expo-linear-gradient`, que ya no se usaba.
- Verificación de tipos automática en GitHub en cada subida.
- Pendiente de esta etapa: carga incremental y tipos generados de Supabase.

## Correcciones: código, buscador y teclado
- Casillas del código con tipografía propia y sin texto fantasma del campo invisible (la «I» ya no depende de la fuente de títulos).
- El teclado ya no se suma dos veces al espacio de la pantalla: se mide cuánto se encogió la ventana y solo se agrega lo que falta (acceso, contraseña y pantallas principales).
- Con el teclado abierto se oculta la barra de pestañas y, al tocar el buscador de Miembros, la lista sube para que la barra quede arriba y los resultados tengan espacio.
- En código, ingreso y registro, al salir el teclado la pantalla baja hasta el botón.

## Tipografía nueva, casillas del código y buscador
- Nueva tipografía: Plus Jakarta Sans en toda la app (títulos y texto), reemplaza a Bricolage Grotesque y Figtree.
- Casillas del código: la letra va en una capa fija, separada de la animación de la casilla.
- Buscador de Miembros: al enfocarlo se pliega el encabezado (título y tarjetas); la barra queda arriba y aparece «Cancelar» para volver.

## Etapa 4 — Portal seguro
- Bitácora de acciones (tabla `bitacora`, solo lectura para el super admin): pagos, anulaciones, plan, suspensión/eliminación, cambios de administrador y contraseñas.
- Los pagos ya no se borran: se anulan con motivo y, opcionalmente, revirtiendo el vencimiento (`portal_anular_pago`) y salen de los totales y del CSV.
- CSP y SRI en el portal; gráfico de ingresos de 12 meses.
## Etapa 5 — Valor para el usuario
- Eventos (puntuales y semanales): botones "Al calendario" (archivo .ics, los semanales con repetición) y "Compartir" (texto por WhatsApp u otra app). Requiere reconstruir la app (nuevas dependencias nativas expo-file-system y expo-sharing).
- Comunicado urgente (solo administradores): interruptor al crear, aviso destacado en rojo arriba del inicio durante 24 h, notificación de prioridad alta con canal propio en Android. La base permite como máximo uno cada 24 h por congregación. Migración `20261203_comunicado_urgente.sql`; función `push` v13.
- Peticiones respondidas: botón "Marcar como respondida" (autor, líderes y administradores) con testimonio opcional de hasta 400 caracteres que solo escribe quien hizo la petición; etiqueta "Respondida" y pestaña nueva. Migración `20261204_peticiones_respondidas.sql`.
- Modo sin conexión (solo lectura): la app guarda una copia de lo último que vio (comunicados, peticiones, eventos, grupos, miembros). Sin internet abre con esa copia y muestra "Sin conexión · actualizado hace X"; al volver la red se sincroniza sola. Publicar, aprobar y demás acciones piden conexión. La copia se borra al cerrar sesión.

## Etapa 6A — Finanzas (base)
- Finanzas se organiza en dos pestañas: Resumen (saldo, ingresos, gastos y movimientos) y Ajustes (cierre de periodo, quién ve las ofrendas, tesoreros y categorías).
- Nueva pantalla Finanzas (Perfil → Finanzas), solo con plan pagado (no en la prueba).
- Primera vez: el administrador elige la moneda (queda fija) y puede registrar un saldo inicial.
- Ingresos y gastos por categoría, saldo, resumen mensual, anulación con motivo (nada se borra) y cierre de periodo.
- Rol de tesorero (lo nombra el administrador); el administrador decide si los miembros ven los totales de ofrenda (nunca quién dio ni los gastos).
- Migración `20261205_finanzas_base.sql`; todo se escribe con funciones y queda en `fin_bitacora`.

## Etapa 6B — Proyectos con meta
- Finanzas → Proyectos: el administrador o tesorero crea un proyecto con meta, descripción, fecha límite opcional y un encargado.
- El encargado (cualquier miembro) registra los aportes, de cualquier monto, de un miembro o de otra persona; se anulan con motivo. La barra de avance suma los aportes vigentes.
- Todos los miembros ven el avance de cada proyecto y lo que aportaron ellos; los aportes de otros solo los ven tesorería y el encargado.
- Migración `20261206_finanzas_proyectos.sql`.

## Etapa 6C — Reportes, comprobantes y recordatorios (Finanzas)
- **Exportar a CSV** (se comparte desde el menú del teléfono): movimientos del mes o todos (pestaña Resumen) y aportes de cada proyecto. Abre bien en Excel y Google Sheets (UTF-8, celdas protegidas contra fórmulas).
- **Recibo de aporte**: al tocar un aporte, "Enviar recibo" genera un texto con proyecto, monto, fecha, total del aportante y lo que falta de la meta; se envía por WhatsApp u otra app. "Anular" sigue ahí.
- **Comprobante (foto)** en ingresos y gastos: se adjunta al registrar o después (Adjuntar/Cambiar foto, Ver comprobante). Se guarda en un almacén **privado** (`comprobantes`), visible solo para tesorería y administración de esa congregación (enlace firmado de 2 minutos).
- **Recordatorio de proyecto por vencer**: cada día (8:00 Honduras), si la fecha límite es en 3 días o menos y la meta no se cumplió, aviso push al encargado, tesoreros y administradores (una vez por fecha límite). Edge function `push` v14.
- Migración: `20261207_finanzas_reportes.sql` (ya aplicada).
- Pendiente de probar en dispositivo; requiere APK nuevo (expo-file-system / expo-sharing).

## Inicio estilo D (prueba de rediseño, inspirado en Dribbble "Finance Dashboard" de Ronas IT)
- Cabecera carbón (#242523) con "Hola, {nombre} / estás al día." en Outfit ligera, resumen y el ticket del próximo evento con "Asistiré".
- Hoja crema que sube sobre la cabecera, con grupos tipo historias (anillo rojo si hay comunicados sin leer) y los comunicados de siempre con sus imágenes.
- La cabecera retrocede al subir la hoja; la barra superior baja con el dedo para que se vea el indicador de actualizar en iOS.
- Fuente nueva: `@expo-google-fonts/outfit` (solo el Inicio la usa). Requiere `npm install` y APK nuevo.
- Prueba: el resto de pantallas y el dock no cambian.
- Inicio D: elástico al soltar (si la hoja queda a medias, sigue hacia donde iba el gesto: arriba o abajo) y, al leer hacia abajo, se esconden la barra superior (queda una franja para hora/batería) y el dock; vuelven al subir un poco o al cambiar de pestaña. Código: `src/ui/dockFx.ts`.
- Inicio D (ajuste): el dock vuelve a ser fijo (ya no se esconde). La fila de congregación/perfil ahora va dentro de la cabecera y se va con el scroll, así que al subir la hoja blanca cubre casi toda la pantalla, dejando solo un margen oscuro para la hora, la batería y la isla dinámica. Se quita `src/ui/dockFx.ts`.
