# Integración financiera con Supabase local

**PASS · 63 comprobaciones** con tres usuarios ficticios, Chromium y los servicios reales de Supabase Auth, PostgREST y PostgreSQL en Docker. La aplicación de prueba usó exclusivamente `http://127.0.0.1:54321` para autenticarse y guardar.

| Área | Comprobaciones realizadas |
| --- | --- |
| Autenticación y permisos | Registro e inicio de sesión. Inserción de datos propios, lectura y edición ajenas bloqueadas por RLS, cambio de propietario rechazado y acceso anónimo sin registros privados. |
| Buckets y reparto | Alta, cambio de nombre y porcentajes, saldos iniciales, redistribución, eliminación con traslado de saldo y reutilización del nombre con un identificador nuevo. |
| Ingresos, gastos y transferencias | Aporte íntegro y reparto automático, confirmación de una transferencia pendiente, gasto categorizado y traslado manual. |
| Tarjetas de crédito | Registro de tarjeta, compra, pago y comprobación de la deuda. |
| Finanzas de pareja | Aporte, gasto compartido, presupuesto, reserva y retiro, anulación y protección frente a la eliminación de un bucket con saldo reservado. |
| Metas y reportes | Propuesta sin escritura, guardado y recuperación del plan aplicado, aportes externos, análisis y CSV de cuentas activas e históricas. |
| Calendario de pagos | Alta y edición desde la tabla, reutilización de categorías y previsión de fondos. La búsqueda, los filtros combinados y la ordenación conservaron los datos y la revisión. |
| Registro e historial de pagos | Cancelar una confirmación conservó la revisión. Un doble clic registró un solo pago y avanzó la fecha de recurrencia. Un pago único quedó marcado y deshabilitado. Los saldos y movimientos bancarios se conservaron. El historial y los totales por mes y año se recuperaron después de recargar. Eliminar una responsabilidad conservó los pagos registrados. |
| Correcciones del historial | Editar la fecha y el importe corrigió solo el pago y la fecha del último pago mostrado. Eliminar la segunda ocurrencia accidental restauró su vencimiento pendiente, conservó el primer pago y mantuvo intactos los demás datos. Se verificaron la cancelación, la persistencia al recargar, el aislamiento del segundo usuario y la conservación de un vencimiento reprogramado manualmente. |
| Respaldo y reinicio | Cancelar desde Cuentas conserva los datos y la revisión. Poner balances a cero descarga automáticamente un respaldo y conserva el calendario. El borrado de movimientos o el reinicio completo piden respaldo y confirmación. El segundo usuario mantuvo intactos sus datos y el primero conservó su acceso. |
| Compatibilidad | Una cuenta anterior sin calendario sigue admitiendo cambios. Una cuenta con calendario conserva sus registros tras actualizar desde la versión anterior. El disparador rechazó una actualización condicional, una inserción con actualización ante conflicto y un formato nuevo incompleto, con los datos y la revisión intactos. |
| Sincronización | Rechazo de una revisión obsoleta. Estados pendiente, error y guardado, recuperación tras recargar y reintento. Un conflicto entre dos sesiones conserva el guardado remoto y permite descargar el borrador local antes de descartarlo. Navegar entre pestañas y recargar el calendario conservó los datos y las revisiones. |

El entorno de prueba usó imágenes oficiales compactas de Supabase y una copia local del SDK servido por la URL configurada en la aplicación. La migración de protección se aplicó en la instancia de Docker con credenciales y registros ficticios.
