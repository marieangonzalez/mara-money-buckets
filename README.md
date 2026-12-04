# Smart Money Buckets

Propuesta de actualización en `feature/format-and-safe-reset`. No desplegada.

## Cambios

- Quicksand/DynaPuff y diseño adaptado de los ZIP académicos recuperados del 29 de noviembre de 2026. Cuatro vistas navegables: Inicio, Cuentas y movimientos, Reportes y Configuración, en el mismo index.html y origen de producción.
- Gestión de buckets en un diálogo nativo accesible por teclado.
- Nuevos usuarios y reinicio completo empiezan sin buckets. El primer bucket recibe 100 %; los siguientes reciben 0 % hasta configurar el reparto.
- Eliminación lógica: los índices históricos permanecen estables, el saldo registrado y ambos porcentajes pasan a la cuenta elegida. Los nombres eliminados pueden reutilizarse como cuentas nuevas. CSV y selectores distinguen las cuentas eliminadas.
- Las cuentas eliminadas conservan historial, quedan fuera del análisis y sus operaciones de saldo quedan protegidas de cambios posteriores. Las transferencias pendientes entrantes se cancelan; las salientes deben resolverse primero. Un apartado de pareja debe moverse antes de eliminar su cuenta. Se necesita otra cuenta activa; para empezar sin ninguna se usa reinicio completo.
- Reinicio individual: balances bancarios a cero conservando historial; eliminar movimientos conservando cuentas/porcentajes; o empezar sin buckets conservando autenticación. La opción de balances se limita al registro bancario, no al módulo independiente de tarjetas/pareja.
- El reinicio exige sincronización completa, descarga de respaldo, comprobación del usuario y texto REINICIAR. Si cambia la sesión o los datos después del respaldo, se exige otro respaldo. El navegador solicita la descarga; el usuario confirma que guardó el archivo.
- El inicio de sesión descarta avisos antiguos o duplicados: una respuesta inicial atrasada no puede reabrir una sesión cerrada ni cargar el usuario anterior.

## Datos y seguridad

Se conserva la tabla `mara_money_data`, el proyecto Supabase, la clave pública existente y el inicio de sesión. No hay migraciones, borrado de usuarios ni DELETE a la base. El reinicio actualiza el JSON de la sesión actual con filtro `user_id` y control de versión `updated_at`, mediante el mecanismo de guardado existente.

Se inspeccionaron solamente metadatos en Supabase: RLS está activado. SELECT e INSERT están limitados a `auth.uid() = user_id`; UPDATE tiene tanto USING como WITH CHECK con la misma condición. No se leyeron registros financieros de producción ni se hicieron escrituras en producción. Además de los datos ficticios de las pruebas, se validó sin modificarlo un respaldo local del 9 de noviembre; ese archivo privado no se incluye en la entrega.

Se conserva la lectura de respaldos v1: campos opcionales ausentes y respaldos antiguos sin `accounts` usan las seis cuentas originales. Se mantiene el reparto histórico y el plan desde el 28 de noviembre para no recalcular ingresos antiguos. La versión anterior de la aplicación no admite el nuevo estado vacío: no debe volver a desplegarse encima de esta versión sin adaptar su validador.

## Pruebas aisladas

`test.cjs` usa Playwright y Chrome/Chromium, bloquea todas las solicitudes de red y sustituye Supabase por un doble en memoria. No usar credenciales reales. Instalar una versión fijada de Playwright (probado con 1.62.1) en un entorno de pruebas y ejecutar `node test.cjs`. Se puede indicar el módulo con PLAYWRIGHT_MODULE y el navegador con TEST_BROWSER; SCREENSHOT_PATH permite elegir la captura.

Comprobaciones: saldos positivos/negativos, redistribución, reutilización de nombres, historial, análisis activo, respaldos antiguos, validación de duplicados, transferencias pendientes, estado vacío, modal/Escape, navegación, ancho móvil/escritorio, respaldo obligatorio, cambio de usuario, reinicio completo y filtros de usuario/revisión al guardar.

`node session-tests.cjs` añade ocho comprobaciones de sesión y sincronización. Reproduce el aviso duplicado de inicio de sesión y verifica la corrección, cierre de sesión antes de una carga programada, cambios rápidos entre usuarios, respuesta atrasada del usuario anterior, rechazo de una revisión desactualizada conservando cambios locales, reconocimiento de un guardado exitoso cuya respuesta se perdió, conservación de cambios sin conexión y cambio de usuario con un guardado aún en curso. Usa un servidor simulado en memoria con red bloqueada; no prueba el motor RLS de PostgreSQL ni credenciales reales.

## Pendiente antes de publicar

El conector de GitHub devuelve 403, pero la subida directa con Git funcionó. La rama remota y la revisión en borrador #3 están disponibles. No hay despliegue. Falta comprobar con cuentas de ensayo en un entorno Supabase separado: inicio de sesión real, RLS con dos usuarios y conflictos concurrentes reales. Se intentó crear una rama de ensayo, pero Supabase la rechazó porque branching requiere Pro o superior. No se creó la rama, no se cambió el plan ni se restauró el otro proyecto inactivo. Las comprobaciones de RLS realizadas aquí fueron inspección de políticas, no intentos de escritura entre usuarios. También falta revisar fuentes desde la red y apariencia en dispositivos físicos. Se conserva el enlace actual: no se cambió la configuración de hosting.

## Entorno local de ensayo

La carpeta `local-tests` contiene una configuración Supabase independiente, la estructura de tabla y las políticas RLS copiadas sin registros, dependencias fijadas y una prueba de integración con dos usuarios ficticios. Docker Desktop fue instalado desde su instalador oficial firmado. El motor no pudo arrancar: Windows sigue indicando que falta WSL. Se intentó solicitar su instalación como administrador, pero no se ha confirmado una instalación correcta. Las pruebas reales de integración están preparadas y pendientes, no aprobadas. Consultar `local-tests/README.md` y `local-tests/run-local.ps1`. No hay enlace al proyecto remoto ni cambios de configuración en la aplicación publicada.

## Referencias recuperadas

`Money-Smart-Buckets-codigos-corregidos (2).zip`: index.html, movimientos.html, reportes.html, configuracion.html, style.css y script.js.

`Money-Smart-Buckets-buckets-personalizados (6).zip`: movimientos.html, style.css y script.js. Ambos están fechados el 29 de noviembre en Descargas. Son referencias de diseño, no se sustituyó el motor de nube por su almacenamiento local. Los ZIP no incluyen la carpeta images que sus páginas referencian; esta propuesta conserva el arte existente y no introduce imágenes faltantes.
