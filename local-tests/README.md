# Pruebas de integración con Supabase local

Esta carpeta configura un Supabase independiente para las pruebas. Contiene la estructura y las políticas de acceso reproducidas en local y la migración que protege el formato del calendario. Usa la configuración de esta carpeta únicamente contra la instancia local de pruebas.

## Requisitos

Docker y Node.js para ejecutar el banco de pruebas. Playwright 1.62.1 y Supabase CLI 3.5.0 están fijados en package-lock.json. Las pruebas aceptan `PLAYWRIGHT_MODULE` para localizar otra instalación de Playwright y `TEST_BROWSER` para elegir Chrome o Chromium. Si el navegador no accede al CDN, `TEST_SUPABASE_SDK` acepta la ruta de una copia local del SDK desde la misma URL que usa la aplicación.

Desde esta carpeta, en Windows ejecuta `./run-local.ps1`. En Linux, ejecuta `npm ci`, `npm start` y `npm test`. El arranque inicial descarga las imágenes locales. Con poco espacio, se pueden usar las imágenes oficiales compactas de Supabase con `SUPABASE_USE_SLIM_IMAGES=1`.

## Qué se comprobará

- Registro e inicio de sesión de usuarios ficticios creados en Auth local.
- Lectura, escritura y cambios de propietario bloqueados por RLS cuando corresponda.
- Inicio de sesión en la aplicación mediante el SDK real, cuentas con nombre reutilizado, ingresos, gastos, transferencias, tarjetas, finanzas de pareja, metas, análisis y reportes CSV.
- Calendario de responsabilidades, categorías personalizadas, recurrencias, filtros e historial persistente.
- Recuperación de cambios pendientes tras una recarga, reintento de red y conflicto entre dos dispositivos con descarga del borrador y recuperación del estado guardado.
- Compatibilidad con datos previos y protección de calendarios contra escrituras de versiones anteriores.
- Cancelación de reinicio sin escrituras, respaldo automático al poner balances a cero y confirmación reforzada para borrar información.

La prueba sirve en memoria una copia de index.html que apunta exclusivamente a `http://127.0.0.1:54321`. El navegador permite los dos orígenes locales de la prueba y la URL del SDK. Los usuarios ficticios permanecen únicamente en el entorno local. Ejecuta `npm stop` para detener los servicios y conservar los datos locales.

## Estado actual

Consulta [RESULTS.md](RESULTS.md) para ver el alcance y el resultado de la última ejecución.
