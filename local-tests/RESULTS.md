# Resultado de integración local

Resultado: **PASS — 11 comprobaciones**.

Entorno independiente en `http://127.0.0.1:54321`, sobre WSL 2, Docker y Supabase CLI 3.5.0. Tabla vacía creada con la estructura y las políticas de producción; todos los usuarios se generaron con identidades ficticias.

1. Registro de dos usuarios mediante Auth local real.
2. Inserción de los datos propios de cada usuario.
3. RLS impide leer los datos del otro usuario.
4. RLS impide actualizar los datos del otro usuario.
5. WITH CHECK impide cambiar el propietario de un registro.
6. Una solicitud anónima no obtiene datos de los usuarios.
7. Una revisión antigua no sobrescribe una actualización posterior.
8. Inicio de sesión real en la interfaz mediante el SDK de Supabase.
9. Creación de un bucket desde la interfaz y guardado confirmado en PostgreSQL local.
10. Reinicio completo mediante descarga de respaldo y confirmación escrita, conservando los datos del segundo usuario.
11. El usuario reiniciado vuelve a autenticarse con su misma contraseña.

La prueba sirve una copia temporal de la aplicación en memoria con el endpoint local. No cambia las constantes de producción. El código rechaza otro API_URL y bloquea solicitudes del navegador a otros destinos, salvo el CDN del SDK y Google Fonts. No usa claves de administración.

Este resultado complementa las pruebas simuladas existentes. Se repitió después de los ajustes de navegación y presentación del reinicio: PASS. La revisión visual independiente pasó 83 comprobaciones en ventanas de 320, 390, 768 y 1440 píxeles; sus capturas se inspeccionaron. No certifica la apariencia en dispositivos físicos ni constituye una publicación: el cambio permanece en la revisión en borrador #3.
