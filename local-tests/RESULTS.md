# Integración local del diseño académico

**PASS — 16 comprobaciones**, con Auth y PostgreSQL/RLS reales en http://127.0.0.1:54321.

1. Registro de dos usuarios ficticios.
2. Inserción de sus datos propios.
3. RLS impide leer datos ajenos.
4. RLS impide actualizar datos ajenos.
5. WITH CHECK impide cambiar el propietario.
6. Acceso anónimo sin datos privados.
7. Revisión antigua rechazada sin sobrescribir el último guardado.
8. Inicio de sesión desde la interfaz con el SDK real.
9. Creación de un bucket desde el formulario académico.
10. Edición desde su tarjeta: nombre y porcentaje con redistribución.
11. Configuración del reparto actual sin perder el reparto anterior.
12. Eliminación desde el modal con transferencia de saldo y redistribución.
13. Descarga del CSV histórico con nombre e identificadores.
14. Sugerencia guardada únicamente en el navegador para el usuario actual.
15. Reinicio con respaldo y confirmación que conserva los datos del segundo usuario.
16. El usuario reiniciado conserva su contraseña.

La referencia visual se comprobó adicionalmente con 92 controles en cuatro tamaños y se inspeccionaron las capturas. No se usaron usuarios reales ni el proyecto Supabase de producción.
