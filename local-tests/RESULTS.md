# Integración financiera con Supabase local

**PASS · 41 comprobaciones** con dos usuarios ficticios, Chromium y los servicios reales de Supabase Auth, PostgREST y PostgreSQL en Docker. La aplicación de prueba usó exclusivamente `http://127.0.0.1:54321` para autenticarse y guardar.

| Área | Comprobaciones realizadas |
| --- | --- |
| Autenticación y permisos | Registro e inicio de sesión. Inserción de datos propios, lectura y edición ajenas bloqueadas por RLS, cambio de propietario rechazado y acceso anónimo sin registros privados. |
| Buckets y reparto | Alta, cambio de nombre y porcentajes, saldos iniciales, redistribución, eliminación con traslado de saldo y reutilización del nombre con un identificador nuevo. |
| Ingresos, gastos y transferencias | Aporte íntegro y reparto automático, confirmación de una transferencia pendiente, gasto categorizado y traslado manual. |
| Tarjetas de crédito | Registro de tarjeta, compra, pago y comprobación de la deuda. |
| Finanzas de pareja | Aporte, gasto compartido, presupuesto, reserva y retiro, anulación y protección frente a la eliminación de un bucket con saldo reservado. |
| Metas y reportes | Propuesta sin escritura, guardado y recuperación del plan aplicado, aportes externos, análisis y CSV de cuentas activas e históricas. |
| Respaldo y reinicio | Respaldo JSON y confirmación para cada modo de reinicio. El segundo usuario mantuvo intactos sus datos y el primero conservó su acceso. |
| Sincronización | Rechazo de una revisión obsoleta. Estados pendiente, error y guardado, recuperación tras recargar y reintento. Un conflicto entre dos sesiones conserva el guardado remoto y permite descargar el borrador local antes de descartarlo. |

El entorno de prueba usó imágenes oficiales compactas de Supabase y una copia local del SDK servido por la URL configurada en la aplicación. Las credenciales y los registros utilizados pertenecían exclusivamente a esta instancia de Docker.
