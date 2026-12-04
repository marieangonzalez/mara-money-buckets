# Ensayo local con Docker

Esta carpeta es independiente del Supabase de producción: no contiene un enlace remoto, claves reales, usuarios reales ni respaldos financieros. La migración reproduce solamente la estructura y las políticas de la tabla existente. No ejecutar estos archivos en producción.

## Requisitos

Docker Desktop funcionando con WSL 2 en Windows y Node.js. Playwright 1.62.1 y Supabase CLI 3.5.0 están fijados en package-lock.json. El programa de pruebas acepta PLAYWRIGHT_MODULE para localizar otra instalación de Playwright y TEST_BROWSER para elegir Chrome/Chromium. El lanzador busca Chrome o Edge ya instalados; si no los encuentra, se necesita instalar Chromium con Playwright.

Desde esta carpeta ejecutar `./run-local.ps1`. Primero comprueba el motor de Docker, instala las dependencias si faltan, inicia solo los servicios locales necesarios y ejecuta las pruebas. La descarga inicial de imágenes puede tardar. No se usa `supabase link`, `db push`, un reinicio de base ni claves de administración.

## Qué se comprobará

- Registro e inicio de sesión de dos usuarios ficticios creados en Auth local.
- Lectura, escritura y cambios de propietario bloqueados por RLS cuando corresponda.
- Rechazo de una actualización con revisión antigua, sin sobrescribir el guardado previo.
- Inicio de sesión en la aplicación mediante el SDK real, creación de un bucket y reinicio voluntario con respaldo y confirmación.
- El reinicio de un usuario conserva los datos del otro y su contraseña sigue funcionando.

La prueba sirve en memoria una copia de index.html que apunta exclusivamente a `http://127.0.0.1:54321`; no modifica las constantes de producción. Rechaza un estado de CLI con otro API_URL. El navegador permite solamente localhost, el CDN del SDK y Google Fonts. No imprime claves ni contraseñas. Los usuarios ficticios permanecen únicamente en el entorno local para inspección; `npm stop` detiene los servicios sin solicitar borrado de sus datos.

## Estado actual

Se verificó la instalación de la herramienta, la inicialización del proyecto y la sintaxis del programa. También se comprobó que se detiene si Supabase local no está disponible. Las pruebas de integración todavía NO se han ejecutado: Docker Desktop quedó instalado, pero su primer arranque informó que falta WSL. La instalación de WSL se solicitó a Windows y puede requerir aprobación de administrador y reinicio. No se ha publicado ningún cambio en producción.
