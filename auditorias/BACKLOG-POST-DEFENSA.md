# ENFLORA — Backlog posterior a la defensa

Fecha: 2 de diciembre de 2026.

Este documento junta pendientes ya identificados en las auditorías de las fases 2 a 8. No implementa ninguno. No pide migraciones ni cambios en producción. La evidencia cita el informe o el archivo vigente. Donde el esquema desplegado no se consultó, queda dicho.

Prioridad: alta si puede reservar stock, cobrar de más, mezclar cuentas o superar un cupo; media si es integridad o una decisión de producto; baja si es limpieza o presentación.

## 1. Continuidad del Juego 420

- **Problema.** El juego original sigue en `/expo-cannabis/ruleta-420` y en `POST /api/expo-cannabis/ruleta` y `/participar`. La landing ya no lo muestra. Cada premio resuelto reserva stock. No hay una función que devuelva una reserva no retirada.
- **Evidencia.** `auditorias/DEFENSA-FASE4-JUEGO420.md`, secciones 2, 8 y 15. `lib/expo-cannabis/configuracion.js` deja `seccionesVisibles` apagadas. La página del juego no lee ese flag.
- **Impacto.** Una visita directa puede crear una partida y descontar disponibilidad real después del evento.
- **Prioridad.** Alta, como decisión. La fase 9 no cambia la disponibilidad pública: queda pendiente de aprobación.
- **Solución propuesta.** Definir si el juego se archiva, se deja solo como demostración de desarrollo, o se vuelve a publicar con stock propio. Si se archiva, cerrar la página y las dos rutas sin borrar tablas, partidas ni contactos.
- **Dependencias.** La decisión comercial. El panel `/admin/expo` sigue leyendo inventario y entregas.
- **Migración.** No, para apagar rutas. Sí, solo si más adelante se quiere devolver reservas o separar el stock del evento.
- **Verificar producción.** Sí, antes de apagar o de tocar inventario: confirmar que las RPC desplegadas coinciden con `supabase/expo-admin.sql`.
- **Tests.** De la ruta cerrada (404 o redirect) y de que el reducer y el SQL de premios no se ejecutan. No reescribir los tests del planificador para forzar el cierre.

## 2. Desactivación de las rutas públicas del juego

- **Problema.** Ocultar la sección de la landing no cierra la URL ni las API. El proxy trata `/expo-cannabis/` como ruta abierta y deja pasar `/api/` sin mirar la fecha de fin.
- **Evidencia.** `auditorias/DEFENSA-FASE4-JUEGO420.md`, sección 2. `proxy.js` incluye `ruta.startsWith("/expo-cannabis/")`.
- **Impacto.** El mismo que el punto 1: escritura anónima de partidas y reservas.
- **Prioridad.** Alta, atada a la decisión del punto 1.
- **Solución propuesta.** Una condición única, leída por la página y por `atenderRuleta`, que responda 404 cuando el evento esté cerrado. Mantener el código y las tablas.
- **Dependencias.** Punto 1. No usar la demostración `/demo/juego-420` como sustituto del cierre: esa ruta solo existe fuera de producción.
- **Migración.** No.
- **Verificar producción.** Sí, con una lectura del comportamiento desplegado, sin crear una partida de prueba que reserve stock.
- **Tests.** La página y el handler rechazan cuando la bandera está cerrada, y siguen el flujo actual cuando está abierta.

## 3. Posible transformación de Admin Expo en Contactos

- **Problema.** `/admin/expo` mezcla inventario, entregas, conteo anónimo de partidas y contactos. Si el juego se archiva, el panel sigue siendo el lugar de los contactos del evento, pero la pantalla sigue hablando de premios y stock.
- **Evidencia.** `auditorias/DEFENSA-FASE3-ADMIN.md`, sección 6. `auditorias/DEFENSA-FASE4-JUEGO420.md`, secciones 2 y 10. El alta de contacto y la partida no se cruzan.
- **Impacto.** Operar contactos dentro de un panel de evento terminado confunde el permiso `expo` con una libreta permanente.
- **Prioridad.** Media. Es una decisión de producto, no un fallo abierto.
- **Solución propuesta.** Si se aprueba, dejar en ese módulo solo el listado, la edición, el consentimiento y la exportación, con el mismo permiso. No borrar `contactos_enflora` ni convertir el módulo en un acceso nuevo.
- **Dependencias.** Punto 1 y punto 4. El CSV ya exige credencial `expo`.
- **Migración.** No, mientras se reutilicen las tablas actuales. Sí, si se crea un módulo distinto con otras políticas.
- **Verificar producción.** Sí, antes de cambiar nombres de RPC o de políticas.
- **Tests.** Los de `tests/admin-expo.test.js` y `tests/contactos.test.js`, más un caso del panel reducido si se llega a separar la vista.

## 4. Trazabilidad de operaciones administrativas

- **Problema.** El módulo Auditoría está retirado en el árbol de trabajo. Las mutaciones de Expo ya no llaman a las RPC `*_auditada`. Usuarios, feedback y partners siguen anotando en sus propias tablas.
- **Evidencia.** `auditorias/DEFENSA-FASE3-ADMIN.md`, hallazgos 6 y 7 y sección 12. `auditorias/DEFENSA-FASE4-JUEGO420.md`, discrepancia 13. La fase 9 no restaura el módulo.
- **Impacto.** Una entrega, un cambio de stock o una exportación de contactos puede quedar sin la fila que antes era condición de éxito.
- **Prioridad.** Media.
- **Solución propuesta.** Decidir si la trazabilidad de Expo vuelve como RPC atómica (la escritura y la fila en la misma transacción) o si alcanza con las tablas que los otros módulos ya escriben. No reintroducir la pantalla como parte de una limpieza.
- **Dependencias.** El diff local que borró `app/admin/auditoria/`. No commitear ese diff sin esta decisión.
- **Migración.** Sí, si se vuelven a crear funciones de auditoría o si hay que retirar funciones `*_auditada` que hayan quedado en la base.
- **Verificar producción.** Sí. Sin el catálogo no se sabe si esas funciones siguen otorgadas a `service_role`.
- **Tests.** Una acción de Expo que falle la auditoría no debe confirmar la mutación, si se elige el esquema atómico. Los tests actuales cubren el panel sin esa fila.

## 5. Autorización legada de Expo

- **Problema.** Quitar un UUID de `ADMIN_IDS` no revoca a quien también entra por el respaldo de Expo (correo fijo, `EXPO_ADMIN_EMAILS`, `EXPO_ADMIN_IDS`).
- **Evidencia.** `lib/admin/respaldos.js`. `auditorias/DEFENSA-FASE3-ADMIN.md`, secciones 5 y 12. `auditorias/ADMIN-SPRINT1-AUTORIZACION.md`.
- **Impacto.** Una baja en la lista principal deja el módulo abierto para el mecanismo viejo.
- **Prioridad.** Media.
- **Solución propuesta.** Confirmar quién debe entrar. Recién ahí vaciar `RESPALDOS_TRANSITORIOS.expo` y dejar de consultar el correo fijo.
- **Dependencias.** Saber el contenido de `ADMIN_IDS`. No se leyó `.env` en las auditorías.
- **Migración.** No. Es configuración y código de autorización.
- **Verificar producción.** Sí, las variables del despliegue, sin imprimirlas en un informe.
- **Tests.** Los de `tests/admin-expo.test.js`: credencial vencida, sin credencial, y un caso en el que el respaldo ya no concede.

## 6. Organización de los 63 scripts SQL

- **Problema.** Los scripts de `supabase/` no son una migración ordenada. Volver a aplicar `admin-partners.sql` después de `promociones.sql`, o `registros.sql` después de `mezclas.sql`, puede recrear firmas viejas. `calendario-tareas.sql` tiene `UPDATE` y `DELETE` de relleno. `esquema.sql` no usa `IF NOT EXISTS`.
- **Evidencia.** `auditorias/DEFENSA-FASE5-SUPABASE.md`, secciones 2, 8, 11 y 16.
- **Impacto.** Reaplicar un archivo histórico puede pisar políticas, duplicar funciones o borrar tareas.
- **Prioridad.** Alta como regla de operación. Baja como trabajo de código, mientras nadie vuelva a ejecutarlos.
- **Solución propuesta.** Congelar los 63 archivos como histórico. No reaplicarlos. La próxima cambio de esquema sale como script nuevo, después de ver el catálogo.
- **Dependencias.** Punto 7.
- **Migración.** No ejecutar la carpeta actual. Un script futuro, sí, cuando haya un cambio concreto.
- **Verificar producción.** Sí, antes de escribir ese script.
- **Tests.** Ninguno contra la base real. Un PGlite de `crear_registro` y de `reservar_pago_cultivo` está propuesto en la fase 5 y sigue sin hacerse.

## 7. Verificación del esquema desplegado

- **Problema.** Las fases 3 a 8 describen tablas y funciones del SQL versionado. No consultaron el catálogo de producción. Un archivo en el repositorio no prueba que esté aplicado.
- **Evidencia.** Encabezados de `DEFENSA-FASE5-SUPABASE.md`, `DEFENSA-FASE4-JUEGO420.md` y `DEFENSA-FASE8-SERVICIOS.md`.
- **Impacto.** Cualquier pendiente que diga «si la migración no está, el cron se detiene» puede ser verdadero o ya resuelto. No se puede afirmar una de las dos.
- **Prioridad.** Alta, como paso previo. No como un cambio.
- **Solución propuesta.** Un volcado de solo lectura del catálogo (funciones, columnas de Plus, cupo de plantas, RAG, recordatorios). Guardarlo como referencia. No rearmar `esquema.sql` a mano.
- **Dependencias.** Acceso de lectura. No usar el rol de servicio para escribir.
- **Migración.** No.
- **Verificar producción.** Es la tarea.
- **Tests.** Comparar firmas esperadas por el JavaScript con el catálogo. No hace falta una suite nueva hasta tener ese volcado.

## 8. Cupo transaccional de plantas

- **Problema.** El plan gratuito admite 9 plantas por unidad y Plus o la licencia admiten 100. El servidor relee el conteo y rechaza, pero dos altas simultáneas pueden superar el límite. El borrador `supabase/pendiente/plantas-cupo-unidad.sql` está comentado y ninguna acción lo llama.
- **Evidencia.** `auditorias/DEFENSA-FASE6-APLICACION.md`, secciones 6 y 21.
- **Impacto.** Una cuenta gratuita puede quedar con más plantas que el plan.
- **Prioridad.** Alta.
- **Solución propuesta.** Una función que cuente y inserte en la misma transacción, con el cupo bajo bloqueo. Revisar el borrador antes de aplicarlo: no cubre el espacio ni los métodos, y el encabezado pide no ejecutarlo.
- **Dependencias.** Punto 7 y punto 9. `consultarPlusActivo` ya participa del tope.
- **Migración.** Sí.
- **Verificar producción.** Sí, antes y después, con una lectura del conteo. No hace falta crear plantas reales para escribir el diseño.
- **Tests.** Dos inserciones concurrentes en PGlite que dejen el cupo en el máximo. No bajar el límite en los tests actuales para hacerlos pasar.

## 9. Alta atómica de cultivos

- **Problema.** El asistente crea espacio, unidades y plantas en pasos. Si uno falla, compensa con `delete`. No es una transacción. El método de la cuenta puede quedar. En un alta doble, el mismo id de foto viaja al ambiente y a las plantas, y `yaGuardado` puede marcar plantas sin haberlas creado.
- **Evidencia.** `auditorias/DEFENSA-FASE6-APLICACION.md`, secciones 7, 8 y 22.
- **Impacto.** Un fallo a la mitad deja un cultivo parcial o un método huérfano. El reintento puede creer que las plantas ya existen.
- **Prioridad.** Alta, junto con el cupo.
- **Solución propuesta.** Una RPC que cree espacio, unidades y plantas juntas, con el cupo del punto 8. En el cliente, no tratar el choque de ids como «el registro de plantas ya existe», y adjuntar fotos solo al payload de plantas.
- **Dependencias.** Punto 8. La corrección de `resolverErrorFotosYaGuardadas` ya está y no alcanza para este hueco.
- **Migración.** Sí, para la RPC. El ajuste del payload de fotos es solo código.
- **Verificar producción.** Sí, el comportamiento de `crear_registro` desplegado antes de cambiar la compensación.
- **Tests.** Fallo simulado a mitad del alta. El caso de fotos compartidas no debe marcar `yaGuardado`. Extender `tests/envio-registro.test.js` sin cambiar los casos que ya pasan.

## 10. Idempotencia completa de registros

- **Problema.** `crear_registro` siempre inserta una fila nueva. No hay clave de idempotencia. Si el cliente reintenta con los mismos ids de foto, se acredita el dueño visible y no se reescribe el payload. Una observación o una mezcla cambiada en ese reintento no entra.
- **Evidencia.** `auditorias/DEFENSA-FASE6-CORRECCION-REGISTROS.md`, sección 3.
- **Impacto.** El reintento seguro evita duplicar fotos. No evita perder el texto que la persona corrigió después del primer commit.
- **Prioridad.** Media.
- **Solución propuesta.** Una clave de idempotencia que devuelva la fila ya creada y permita aplicar solo el delta todavía no guardado. Exige un contrato nuevo de la RPC.
- **Dependencias.** Punto 7 y punto 9.
- **Migración.** Sí.
- **Verificar producción.** Sí.
- **Tests.** Reintento con la misma clave y otro texto. Los 13 casos de `tests/envio-registro.test.js` siguen describiendo el contrato actual.

## 11. Archivos huérfanos de Storage

- **Problema.** La fila y el objeto de Storage son dos sistemas. Si `remove` falla, el archivo queda. La corrección de registros no borra objetos cuando no puede acreditar el dueño. No se corrió un inventario de huérfanos.
- **Evidencia.** `auditorias/DEFENSA-FASE6-APLICACION.md`, sección 21. `auditorias/DEFENSA-FASE6-CORRECCION-REGISTROS.md`, sección 2.
- **Impacto.** Espacio ocupado y, si una URL firmada sigue vigente, un archivo que la interfaz ya no muestra.
- **Prioridad.** Media.
- **Solución propuesta.** Un listado de solo lectura de objetos sin fila, y el borrado en un paso aparte y aprobado. No borrar desde la app en el mismo cambio que arregla el alta.
- **Dependencias.** Punto 7. Credenciales de Storage de lectura.
- **Migración.** No, para listar. El borrado no es una migración SQL.
- **Verificar producción.** Sí. Es el único lugar donde están los objetos.
- **Tests.** La decisión de conservar o borrar, con filas armadas, como ya hace `resolverErrorFotosYaGuardadas`. No hace falta un test que llame a Storage real.

## 12. RAG sin corpus local y corpus remoto sin verificar

- **Problema.** El motor por defecto es `local`. `contenido/guia-cultivo/` no tiene JSON editoriales. El corpus de Supabase no se contó. El índice HNSW de `supabase/flora-rag.sql` está comentado.
- **Evidencia.** `auditorias/DEFENSA-FASE7-FLORA.md`, secciones 7 y 17. `auditorias/DEFENSA-FASE5-SUPABASE.md`, secciones 1 y 10.
- **Impacto.** Flora puede hablar del cultivo de la cuenta y no de la guía. No es una fuga de datos. Es una capacidad que el repositorio no puede demostrar como poblada.
- **Prioridad.** Media.
- **Solución propuesta.** Contar fuentes, documentos y fragmentos con la consulta de solo lectura de la fase 5. Si el número crece, decidir el índice HNSW. No inventar un corpus local para la defensa.
- **Dependencias.** Punto 7. Las Edge Functions de RAG y `GEMINI_API_KEY` para embeddings. No se modifican en este backlog.
- **Migración.** Solo si, después del conteo, se activa el índice. Hoy no.
- **Verificar producción.** Sí.
- **Tests.** Los de búsqueda local vacía y de degradación ya existen. Un test del conteo remoto no corresponde hasta tener el volcado.

## 13. Diferenciación comercial de Flora

- **Problema.** Plus y la licencia cambian el cupo de plantas (9 contra 100) y la tanda de galería (12 contra 36). El chat no tiene un cupo distinto por plan. `POLITICA_FLORA_IA` todavía dice que la suscripción Plus, como beneficio exclusivo de Flora, no está implementada. Sugerencias por cultivo, avisos meteorológicos de pago, esquejes y ADN cannábico siguen como textos, no como funciones.
- **Evidencia.** `auditorias/DEFENSA-FASE7-FLORA.md`, sección 12. `auditorias/DEFENSA-FASE8-SERVICIOS.md`, secciones 6 y 20.
- **Impacto.** La defensa puede prometer un Flora de pago que el código no separa. El párrafo viejo contradice el cupo de plantas.
- **Prioridad.** Media para el texto de la política. Baja para beneficios que no están vendidos.
- **Solución propuesta.** Corregir la frase: Plus cuenta para plantas y galería; el chat sigue sin cuota comercial. No agregar un cupo de chat sin una decisión de producto.
- **Dependencias.** Ninguna migración para corregir el párrafo. Un cupo comercial futuro depende del punto 14.
- **Migración.** No.
- **Verificar producción.** No, para el texto. Sí, si se afirma que Plus está cobrando en vivo: ver punto 15.
- **Tests.** Uno que fije la frase y los números 9, 100, 12 y 36. No inventar un tope de mensajes por plan en el test.

## 14. Rate limiting persistente

- **Problema.** Flora limita 6 mensajes por minuto y 40 por hora en un `Map` del proceso. No se comparte entre instancias y se pierde al reiniciar. La cotización del dólar también vive en memoria del proceso. Otros cupos (push, contactos) están en SQL.
- **Evidencia.** `auditorias/DEFENSA-FASE7-FLORA.md`, secciones 1, 12 y 17. `auditorias/DEFENSA-FASE8-SERVICIOS.md`, corrección propuesta 5.
- **Impacto.** Con más de una instancia, el tope de Flora se multiplica. No abre la base ni la clave de Gemini por sí solo.
- **Prioridad.** Media.
- **Solución propuesta.** Persistir el cupo de Flora y, si hay más de una instancia, la cotización vigente. Mantener el fail-closed actual hasta ese cambio.
- **Dependencias.** Punto 13, si el cupo pasa a ser comercial. La cotización es independiente.
- **Migración.** Sí, para una tabla de cupo o de cotización.
- **Verificar producción.** Sí, la cantidad de instancias del despliegue, antes de tratar el `Map` como suficiente.
- **Tests.** Dos procesos que compartan el mismo tope. Los tests actuales del `Map` siguen valiendo para una sola instancia.

## 15. Renovación de importes Plus

- **Problema.** El cron que actualiza el importe en pesos exige `supabase/pendiente/plus-auditoria-renovacion.sql`. Si no está aplicado, no hace `PUT`. Si la cotización cae, Mercado Pago puede cobrar el importe anterior. `PLUS_LIVE_ENABLED` no se leyó.
- **Evidencia.** `auditorias/DEFENSA-FASE8-SERVICIOS.md`, secciones 8, 18 y 19.
- **Impacto.** Un débito puede salir por un monto viejo. Es el riesgo de dinero documentado en el propio archivo.
- **Prioridad.** Alta si Plus está cobrando en vivo. Desconocida hasta ver la bandera y el catálogo.
- **Solución propuesta.** Leer la bandera y las columnas. Si faltan, no presentar el cron como activo. Si están, el diseño actual ya evita el `PUT` sin cotización: dejarlo así hasta decidir si se persiste el último importe bueno.
- **Dependencias.** Punto 7 y punto 14.
- **Migración.** Sí, solo si el archivo pendiente no está aplicado y se decide activar el cron. No ejecutarlo el día de la defensa.
- **Verificar producción.** Sí.
- **Tests.** Los del cron en modo fail-closed. No agregar un test que exija columnas que el repositorio marca como pendientes.

## 16. Estados de suscripciones y webhooks fuera de orden

- **Problema.** `transicionEstadoInternoPermitida` existe y ningún otro archivo la llama. El webhook escribe el estado que devuelve el `GET` remoto. Un cobro rechazado pasa la fila a `past_due` y apaga los beneficios de esa fila, también si había un período ya pago. La vuelta a la URL de resultado no acredita sola.
- **Evidencia.** `auditorias/DEFENSA-FASE8-SERVICIOS.md`, secciones 8, 10 y 20.
- **Impacto.** Un webhook atrasado o repetido no está filtrado por la función de transición. Un rechazo corta Plus enseguida.
- **Prioridad.** Media. Alta solo si se quiere prometer el período pago después de un rechazo: hoy el código no lo hace.
- **Solución propuesta.** Decidir la regla de producto de `past_due`. Si se mantiene, cablear la transición al aplicar el preapproval o borrar la función muerta. No cambiar la comparación de importes ni la firma del webhook.
- **Dependencias.** Punto 15. La acreditación sigue viniendo del `GET` y de la reconciliación, no de la URL.
- **Migración.** No, para cablear la función en Node. Sí, si la regla nueva necesita una columna.
- **Verificar producción.** Sí, que el secreto del webhook esté cargado, sin leerlo ni disparar un aviso real.
- **Tests.** Un estado que la transición prohíbe no se escribe. Un `past_due` con el comportamiento que se elija. No aflojar los tests de importe y de firma.

## 17. Desvinculación de dispositivos push

- **Problema.** Al cerrar sesión, el cliente llama a `desvincularInstalacionActual` y deja `usuario_id` en null. No borra la suscripción del navegador ni la marca inactiva. Si el `fetch` falla, el endpoint sigue en la cuenta anterior.
- **Evidencia.** `auditorias/DEFENSA-FASE8-SERVICIOS.md`, secciones 4 y 18. `componentes/cerrar-sesion.js`.
- **Impacto.** Un teléfono compartido puede recibir recordatorios de la cuenta previa hasta un vínculo nuevo.
- **Prioridad.** Media.
- **Solución propuesta.** Reintentar la desvinculación al volver a tener red, o bloquear el cierre solo si se quiere garantía. No borrar el endpoint del navegador: sirve para la campaña anónima de la landing.
- **Dependencias.** El cron de recordatorios, que manda a las suscripciones activas del usuario.
- **Migración.** No, si alcanza con el `POST` actual y un reintento. Sí, si se agrega un estado intermedio.
- **Verificar producción.** No hace falta para describir el fallo. Sí, antes de afirmar que en el despliegue el cierre siempre desvincula.
- **Tests.** `fetch` rechazado: la sesión igual puede cerrarse y queda un intento pendiente visible, si se elige el reintento. El orden actual (guías, desvincular, `salir`) se conserva.

## 18. Acuses de recepción de recordatorios

- **Problema.** La prueba manual manda un recibo y el service worker puede avisar que mostró la notificación. El recordatorio de calendario no manda `prueba` ni `recibo`. Un HTTP 201 del proveedor no significa que la persona lo haya visto. `visualizado` queda en falso.
- **Evidencia.** `auditorias/DEFENSA-FASE8-SERVICIOS.md`, secciones 4, 5 y 20.
- **Impacto.** No se puede demostrar «le llegó al teléfono». Se puede demostrar «el proveedor aceptó el envío».
- **Prioridad.** Baja, salvo que se necesite el acuse para soporte.
- **Solución propuesta.** Dejar el cron como está. Agregar un acuse parecido al de la prueba solo si hace falta medirlo. No tratar el 201 como lectura.
- **Dependencias.** Punto 17. El cron y `CRON_SECRET` no se verificaron en vivo.
- **Migración.** Sí, si se guarda un acuse de pantalla. No, para seguir con el significado actual.
- **Verificar producción.** Sí, si se afirma que Vercel dispara el cron cada minuto.
- **Tests.** El clasificador sigue con `visualizado` en falso ante un 201. Un acuse nuevo tendría su propio test y no cambiaría ese caso.

## 19. Dependencias sin uso

- **Problema.** `@hugeicons/core-free-icons`, `@hugeicons/react` y `matter-js` siguen en `package.json`. El árbol activo no los importa. `matter-js` entraba por `FolderFloat`, ya eliminado.
- **Evidencia.** `auditorias/DEFENSA-FASE2-SPRINT3.md`, sección 6. Búsqueda del 2 de diciembre de 2026: ningún import de esos paquetes en el código de la aplicación.
- **Impacto.** El lock pesa más. No entran al bundle de la landing.
- **Prioridad.** Baja.
- **Solución propuesta.** Sacarlos de `package.json` y regenerar el lock con pnpm, en un cambio aparte.
- **Dependencias.** Ninguna de producto. Regenerar el lock cambia el árbol de instalación.
- **Migración.** No.
- **Verificar producción.** No. Conviene un build después de regenerar el lock.
- **Tests.** La suite general, para ver que nadie los importaba de forma indirecta.

## 20. Advertencias de imágenes

- **Problema.** ESLint informa `@next/next/no-img-element`. La línea base de esta fase es 31 advertencias y 0 errores. Varias son SVG locales, URLs firmadas, blobs o piezas con `onError` propio. `next/image` no mejora esos casos sin configuración extra.
- **Evidencia.** `auditorias/DEFENSA-FASE2-SPRINT2.md`, sección 12.
- **Impacto.** Ruido en el lint. No es un fallo de la defensa. Convertirlas todas puede romper logos, galería y la ruleta.
- **Prioridad.** Baja.
- **Solución propuesta.** Dejarlas. Si se toca una pantalla por otra razón, evaluar solo las fotos estáticas de `public/images` que no dependen de un error propio. No silenciar la regla en bloque.
- **Dependencias.** Ninguna.
- **Migración.** No.
- **Verificar producción.** No.
- **Tests.** No hay un test de la regla. El criterio es no subir el número de advertencias al agregar pantallas.

## 21. Simplificaciones pendientes

- **Problema.** Quedan piezas que no cambian el resultado y que las auditorías marcaron para no borrar el día de la defensa.
- **Evidencia.** `auditorias/DEFENSA-FASE4-JUEGO420.md`, sección 12: `elegirPorPeso` sin uso en el juego real, `p_ronda` ignorado, `p_giro` ignorado, `PantallaVictoria` sin camino, la segunda pregunta especial `cultivo-estomas` fuera del sorteo, el `check` de aciertos más ancho que la regla. `auditorias/DEFENSA-FASE3-ADMIN.md`, sección 13: `VistaInformativa` sin callers, nueve `getUser` por pantalla, `rpcArgumentos` de Expo sin declarar, dos firmas de `alta_campana_partners_admin`. `auditorias/DEFENSA-FASE6-APLICACION.md`, sección 22: cancelar y borrar tarea sin pantalla, `hrefRegistroDesdeTarea` sin cablear, `useMemo` del formulario de tarea. `auditorias/DEFENSA-FASE2-SPRINT3.md`, sección 14: componentes de lanzamiento fuera de la landing, título anterior durante la salida del panel de funcionalidades.
- **Impacto.** Más código para explicar. Borrarlas ahora no arregla un incidente y puede sacar un camino que un spec todavía nombra.
- **Prioridad.** Baja.
- **Solución propuesta.** Un diff por familia (juego, admin, tareas, landing), con el test que ya cubre el comportamiento que se conserva. No unificar todo en una limpieza general.
- **Dependencias.** Punto 6 para las firmas SQL duplicadas: primero el catálogo, después un `DROP` de la firma corta.
- **Migración.** Solo para las firmas duplicadas de partners y para retirar `reclamar_avisos_tareas` si el catálogo muestra que sigue otorgada y nadie la llama.
- **Verificar producción.** Sí, antes de cualquier `DROP`. No, para borrar un componente de React que ningún archivo importa.
- **Tests.** Los de la familia que se toque, sin cambiar expectativas para que el borrado «pase».

## 22. Otros pendientes que no entran en los puntos anteriores

- **Guías de la app.** El código existe y `GUIAS_ACTIVAS` no las monta. Evidencia: fase 6, sección 21. Prioridad baja. Sin migración.
- **Zona horaria del alta y del historial.** El historial corta en Argentina y varias fechas de alta usan el calendario del proceso. Evidencia: fase 6, sección 21. Prioridad media si el servidor no está en esa zona. Sin migración hasta medir un caso.
- **`partners_frecuencia.usuario_id` sin clave foránea.** La política sí compara `auth.uid()`. Evidencia: fase 5, riesgo 7. Prioridad baja. Migración sí, después del catálogo.
- **Contenido viejo de `GUIA_ESTUDIO.md`.** Los capítulos 1 a 25 no se reescribieron. Los índices están en las fases 6, 7 y 8. La revisión integral es la fase 10. Prioridad media para el texto de estudio, no para el funcionamiento.

## Qué no es un pendiente de implementación

- Restaurar el módulo Auditoría por limpieza. Solo vuelve si se elige el punto 4.
- Borrar inventario, participantes, contactos o tablas del juego.
- Ejecutar los SQL de `supabase/` o de `supabase/pendiente/` como parte de este cierre.
- Corregir en masa las 31 advertencias de imágenes.
- Agregar la demostración del juego a la landing. `/demo/juego-420` queda fuera de producción y fuera del enlace público.
