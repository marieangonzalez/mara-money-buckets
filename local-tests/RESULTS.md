# Integración local del diseño académico

**PASS — 20 comprobaciones**, con Auth y PostgreSQL/RLS reales en http://127.0.0.1:54321.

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
12. Calcular una propuesta por metas no escribe datos.
13. Aplicarla guarda las metas solo para el usuario actual y conserva el reparto anterior.
14. Las metas y aportes externos se recuperan después de recargar.
15. Un aporte destinado a una cuenta se registra completo allí y no aumenta el ingreso propio del plan.
16. Eliminación desde el modal con transferencia de saldo y redistribución.
17. Descarga del CSV histórico con nombre e identificadores.
18. Sugerencia guardada únicamente en el navegador para el usuario actual.
19. Reinicio con respaldo y confirmación que conserva los datos del segundo usuario.
20. El usuario reiniciado conserva su contraseña.

La referencia visual y el planificador se comprobaron adicionalmente con 104 controles en cuatro tamaños. El cálculo por metas tiene 21 comprobaciones aisladas adicionales. No se usaron usuarios reales ni el proyecto Supabase de producción.
