# Smart Money Buckets — preparación de publicación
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
