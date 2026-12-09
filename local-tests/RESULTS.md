# Integración financiera con Supabase local

**PASS · 54 comprobaciones** con tres usuarios ficticios, Chromium y los servicios reales de Supabase Auth, PostgREST y PostgreSQL en Docker. La aplicación de prueba usó exclusivamente `http://127.0.0.1:54321` para autenticarse y guardar.

| Área | Comprobaciones realizadas |
| --- | --- |
| Autenticación y permisos | Registro e inicio de sesión. Inserción de datos propios, lectura y edición ajenas bloqueadas por RLS, cambio de propietario rechazado y acceso anónimo sin registros privados. |
| Buckets y reparto | Alta, cambio de nombre y porcentajes, saldos iniciales, redistribución, eliminación con traslado de saldo y reutilización del nombre con un identificador nuevo. |
| Ingresos, gastos y transferencias | Aporte íntegro y reparto automático, confirmación de una transferencia pendiente, gasto categorizado y traslado manual. |
| Tarjetas de crédito | Registro de tarjeta, compra, pago y comprobación de la deuda. |
| Finanzas de pareja | Aporte, gasto compartido, presupuesto, reserva y retiro, anulación y protección frente a la eliminación de un bucket con saldo reservado. |
| Metas y reportes | Propuesta sin escritura, guardado y recuperación del plan aplicado, aportes externos, análisis y CSV de cuentas activas e históricas. |
| Calendario de pagos | Alta desde el formulario plegable, categoría personalizada y reutilización, previsión de fondos, avance de un vencimiento recurrente, pago único, y filtro mensual e historial persistentes. Marcar un pago conserva los movimientos y saldos bancarios. Eliminar un pago programado conserva su historial. |
| Respaldo y reinicio | Cancelar desde Cuentas conserva los datos y la revisión. Poner balances a cero descarga automáticamente un respaldo y conserva el calendario. El borrado de movimientos o el reinicio completo piden respaldo y confirmación. El segundo usuario mantuvo intactos sus datos y el primero conservó su acceso. |
| Compatibilidad | Una cuenta anterior sin calendario sigue admitiendo cambios. Una cuenta con calendario conserva sus registros tras actualizar desde la versión anterior. El disparador rechazó una actualización condicional, una inserción con actualización ante conflicto y un formato nuevo incompleto, con los datos y la revisión intactos. |
| Sincronización | Rechazo de una revisión obsoleta. Estados pendiente, error y guardado, recuperación tras recargar y reintento. Un conflicto entre dos sesiones conserva el guardado remoto y permite descargar el borrador local antes de descartarlo. |

El entorno de prueba usó imágenes oficiales compactas de Supabase y una copia local del SDK servido por la URL configurada en la aplicación. La migración de protección se aplicó en la instancia de Docker con credenciales y registros ficticios.
