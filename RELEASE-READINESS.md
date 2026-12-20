# Smart Money Buckets — preparación de publicación

## Estado verificado — 20 de diciembre de 2026

Las secciones posteriores conservan el historial de preparación; sus pendientes no describen necesariamente la versión actualmente publicada.

- Publicado el candidato 08aab5f33122511abdc3ee54cb83933d2e30f13a en https://mara-money-test.pages.dev/, despliegue db4687a6-77c0-4031-840f-3fdd1d2a7eba. Sus 20 archivos públicos coincidieron mediante SHA256 con el paquete canónico. Las tres validaciones de GitHub terminaron correctamente: 50691244722, 50691244717 y 50691244793. Las publicaciones automáticas permanecen pausadas.
- FirstBank: reconexión real completada por la titular. La interfaz mostró «Conexión recuperada», conservó las cuatro cuentas y sus vínculos, y el resumen visible coincidió con la referencia anterior. No se solicitó sincronización como parte de la prueba ni se registraron operaciones financieras. Esta comprobación no certifica datos bancarios en tiempo real.
- Safari físico: la titular confirmó Inicio sin desbordamiento, registro manual sin guardar, apertura/cancelación de un pago, ambas instituciones sin duplicados, atajo desde movimientos a cobros del día, giro de pantalla y recarga con sesión, total y etiqueta conservados. Dispositivo comunicado: iPhone 17 Pro Max, iOS 27.3. Validación guiada por la titular; no es un informe de automatización sobre ese dispositivo.
- Siguen sin acreditarse en este registro Android físico, reconexión real de Banco Popular, auditoría profesional de cálculos fiscales y un ensayo privado de restauración de un respaldo real. No forzar reconexiones saludables para repetir una prueba ni usar datos reales para probar escrituras.
- El piloto bancario no equivale a disponibilidad general. Las pruebas que guardan o eliminan datos deben permanecer en entornos sintéticos aislados. No ejecutar transferencias reales ni modificar registros financieros de la titular durante la validación.

## Punto de partida
PR #13 integrado en feature/smart-finance-redesign (4cfe14321a9508c0339d7c0387a29115188073b8). El commit 0fcf4112c80a8c3987128fb0c4fa0ea5b0823023 aprobó los cuatro jobs en la ejecución 48942302848. No se ha fusionado a main.

## Ensayo aislado
La rama feature/release-readiness incorpora un ensayo de respaldo completo y restauración PostgreSQL 17 con dos identidades ficticias, aplicación de las migraciones aditivas a la copia restaurada, comparación del hash de filas financieras y validaciones SQL/RLS. No contiene ni descarga datos reales. El workflow genera el nombre de migración con la CLI fijada en package-lock y prepara un paquete estático con una lista explícita de archivos públicos. No publica archivos ni conecta bancos.

## Preflight de producción
- El historial alojado observado contiene únicamente 20261209122753_protect_calendar_format. No aplicar la copia local del esquema, la migración local de calendario ni la de Sandbox a producción.
- Obtener respaldo privado recuperable del proyecto real (esquema, datos, roles y Auth según procedimiento oficial); comprobar restauración en un entorno privado aislado. No guardar exportaciones en GitHub, chats o logs. El ensayo sintético no reemplaza este requisito.
- Verificar permisos, RLS, trigger de calendario, historial de migraciones, objetos conflictivos y soporte de contraseñas comprometidas. Aplicar únicamente migraciones nuevas revisadas, con timeout y transacción. Conservar esquema compatible durante rollback; no borrar tablas ni restablecer usuarios.
- Publicar únicamente archivos permitidos de la aplicación, con bankProductionEnabled=false. No desplegar local-tests, funciones, migraciones, respaldos, archivos privados ni secretos como sitio web. Confirmar plataforma y URL canónica antes de publicar.
- Verificar login, registro manual, navegación móvil, edición, exportación e importación en cuenta de prueba. Validar Safari de un iPhone físico; Playwright WebKit no sustituye esa prueba.
- Configurar Plaid Production y Supabase en servidor con autorización específica, sin compartir secretos. Confirmar instituciones disponibles, cupo, origen y retorno OAuth exactos. Desplegar funciones con banderas apagadas, verificar acceso no autorizado y solo después habilitar un piloto controlado.
- Plan de reversión: apagar las banderas bancarias, conservar claves/recibos e historial, detener nuevas conciliaciones; restaurar versión frontend compatible. No regresar a un cliente que descarte smartSchema 3. No revertir datos del usuario mediante DROP, TRUNCATE, reset ni restauración indiscriminada.

Referencias: https://supabase.com/docs/guides/platform/backups y https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore .

## Resultados de ensayo confirmados
- GitHub Actions 48942700851: ambos jobs aprobados (restauración y migración; preparación de migración y paquete).
- La CLI 3.5.0 generó 20261212063923_protect_money_smart_format.sql; se conserva en release/migrations junto con la migración aditiva de estado bancario de producción. El workflow verifica que sean idénticas al código ensayado. No se copian las migraciones locales de base, calendario ni Sandbox.
- Los 15 archivos estáticos permitidos pasaron su comprobación SHA-256. No hay despliegue. El respaldo de ensayo contiene únicamente dos identidades sintéticas y se elimina al finalizar.
- La ejecución 48942541573 posterior al merge del PR #13 también aprobó el workflow principal.
- Las políticas alojadas SELECT, INSERT y UPDATE están limitadas al propietario auth.uid(); no existen todavía la tabla bancaria ni el trigger Smart. service_role tiene los permisos requeridos de lectura/actualización sobre la tabla financiera. Estos datos se verificaron con consultas de catálogo, no leyendo movimientos o saldos.

Orden de migración de producción (solo tras respaldo privado verificado): primero estado bancario, luego guard de formato (orden ensayado), ambos sin modificar filas financieras existentes. Revisar versión del historial y aplicar explícitamente cada archivo; no ejecutar db push sobre la carpeta local-tests.

## Auditoría integrada — 13 de diciembre de 2026
- PR #51 y #52 superaron los cuatro jobs; el fallo inicial de Supabase local en #51 fue un puerto ocupado, corregido al repetir el job. Se integraron en desarrollo, hasta ba2db1ca6e35c58b35509d75c003ee94b0f4926b. La validación de la integración exacta se ejecuta por separado (49189143255).
- Revisados los flujos de diagnóstico, redistribución, recuperación, reparto adaptativo y compras. Esta auditoría corrige saldos negativos truncados a cero, pérdida de acceso bancario durante una sesión y vencimiento de información mientras la vista permanece abierta. Conserva solo índices de buckets previamente vinculados en memoria cuando se pierde autorización, limpia al cambiar de sesión, e invalida respuestas bancarias tardías. No confirma que un saldo del proveedor sea en tiempo real.
- Nuevos casos de regresión: cuenta sobregirada, proyección con saldo negativo, vínculo temporalmente sin acceso y vencimiento de información. Pendientes resultados de CI de esta rama.
- No se revisaron movimientos reales, no se aplicaron migraciones ni se publicó código. Quedan pendientes ensayo privado de respaldo real, validación del esquema remoto y banderas de piloto, verificación de antigüedad efectiva de balances del proveedor, prueba física iOS/Android, OAuth e instituciones reales, revisión final del paquete y aprobación explícita de despliegue. La conexión bancaria en piloto no equivale a disponibilidad general; el cliente tiene bankProductionEnabled=false y bankPilotEnabled=true con comprobación de autorización del servidor.
- Alcance futuro no bloqueante para una primera versión manual: importación bancaria automática, ejecución de transferencias, espacios con colaboradores y nómina real no se consideran terminados. No prometer disponibilidad general de banca o solvencia.

## Revisión móvil y accesibilidad de las funciones preventivas
- PR #53 y la integración anterior aprobaron los cuatro jobs. #53 integrado en 1ae2ddd9fc6a318e961b87c1a754fb6f4a4070ef.
- Auditoría del código de paneles de flujo, redistribución, recuperación y compras: conservación de fecha, frecuencia, panel abierto y foco durante una actualización del diagnóstico; selector nativo de cuentas sin reconstrucción innecesaria; limpieza al cerrar sesión; controles de 44 px, foco visible y diseño adaptable para 320 px. Nuevos casos sintéticos Chromium/WebKit pendientes de CI. No se declara conformidad WCAG ni se sustituye una prueba de dispositivo físico.

## Candidato final: ensayo reproducible, sin despliegue
- PR #54: lógica, guard y Supabase local aprobados en la primera ejecución; el test de navegador alcanzó las verificaciones móviles, pero la navegación de la prueba alteró las preferencias del tutorial antes de su prueba de regresión. Se aisló el ensayo móvil al final de la suite en b856693eb9d25acfc023ea6e7064a20f9711d34c. Su nueva ejecución 49191493167 sigue pendiente; no fusionar #54 hasta verificarla.
- El workflow de ensayo se ejecutará también para esta rama candidata y los merges en integración. Verifica identidad de migraciones, respaldo/restauración sintéticos, aislamiento RLS, privilegios de RPC y hash de registros antes/después de las pruebas. El paquete debe contener exactamente los 19 archivos públicos permitidos y su manifiesto de checksums; verifica también manifest PWA e iconos. No contiene exportaciones ni archivos de servidor. No se publica ningún artefacto al sitio.

### Puertas finales (no marcar completadas por inferencia)
| Puerta | Evidencia necesaria |
|---|---|
| Revisión móvil integrada | PR #54 aprobado y fusionado en desarrollo |
| CI del candidato exacto | 4 jobs aprobados y 2 del ensayo de publicación, después del merge final |
| Producción: respaldo | Confirmación privada de respaldo recuperable y ensayo aislado del proyecto real |
| Producción: catálogo | Verificar migraciones realmente instaladas, RLS, guard y RPC; no leer saldos ni movimientos |
| Prueba de usuario | Cuenta propia de prueba, sin usar cuentas de familiares; Safari iPhone y Android, login, guardado, restauración de respaldo, navegación y cierre de sesión |
| Banca piloto | Confirmar autorización de servidor, disponibilidad de instituciones, OAuth de móvil y actualización efectiva de balances; mantener acceso general deshabilitado |
| Publicación | Aprobación expresa, revisión de paquete y orden de migración; sin reset ni cambios en cuentas de terceros |

El ensayo en CI no constituye respaldo de producción. Si el respaldo, compatibilidad o autorización no se confirman, mantener PR #11 en borrador. No ejecutar db push ni fusionar main como parte de la preparación.
