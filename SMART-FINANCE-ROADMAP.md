# Money Smart Buckets — rediseño y requisitos maestros

## Misión y alcance
Anticipar, organizar y proteger el flujo de efectivo de personas, familias y negocios. No garantizar solvencia ni evitar quiebras, no sustituir asesoramiento legal, contributivo o contable. Mantener la experiencia manual aunque Plaid no esté conectado. La primera usuaria del rediseño utilizará una cuenta nueva; conservar el acceso, datos y funcionalidades de las cuentas anteriores. No restablecer ni migrar destructivamente usuarios existentes.

## Módulos
- Smart Setup: perfiles combinables (asalariado, cuenta propia, negocio, empresa con empleados, mixto, familiar), jurisdicción, frecuencia de ingresos, calendario de trabajo, obligaciones, metas y conexión bancaria opcional. Propuesta editable; onboarding nuevo y configuración voluntaria para usuarios existentes.
- Smart Banking: reutilizar la integración Plaid en desarrollo. Enlazar cada cuenta bancaria a un bucket estable, importar y conciliar transacciones pendientes/definitivas sin duplicados, mostrar última actualización, no asumir tiempo real ni ejecutar transferencias sin un producto autorizado. No publicar secretos.
- Smart Responsibilities: crear compromisos manualmente antes de los cobros, importe, categoría, frecuencia, primer vencimiento, término opcional, cuenta de pago, reserva anticipada y conciliación. Calendario por fecha real y seguimiento por ocurrencia. Los aportes virtuales no son gastos; evitar duplicar partidas incluidas dentro de un presupuesto agrupado.
- Smart Allocation: porcentajes base, objetivos, prioridades, reservas protegidas, vencimientos, reposición cuando baja el saldo y redistribución de excedentes con consentimiento. Modos fijo, asistido y automático virtual autorizado. Usar centavos enteros, conservar la suma del ingreso y mantener historial de propuestas y decisiones; no modificar repartos anteriores. Si una meta se alcanza, preguntar destino del excedente o retenerlo. Si faltan fondos, mostrar déficit y no prometer preservar sueldo a toda costa. Separar saldo confirmado de transferencias pendientes y evitar asignar dinero ya comprometido.
- Smart Shared Finance: fondos administrados de terceros separados de patrimonio, ingresos propios, ahorro y distribución. Aportaciones externas, gastos compartidos, proporciones configurables y reembolsos conciliados. No contabilizar transferencias como ingresos nuevos ni duplicar gastos. Consentimiento y aislamiento de datos.
- Smart Tax: para todos los perfiles, jurisdicción y año fiscal; contribuciones sobre ingresos, Seguro Social/Medicare cuando corresponda, retenciones, pagos estimados, obligaciones patronales. Modo manual y estimación anual, reservas por periodo, calendario, pagado/pendiente/reservado. Cálculos fiscales específicos solo con reglas actualizadas, revisión profesional y pruebas.
- Smart Savings: metas escalonadas, fondo de emergencia, reservas de negocio y reposición.
- Smart Debt: préstamos, crédito, cuotas, vencimientos y pagos restantes; distinguir principal, intereses y pagos. No contar desembolsos de préstamos como ganancias ni duplicar compras y pagos de tarjetas.
- Smart Forecast/Protection/Recovery: flujo proyectado por fecha, escenarios de ingresos bajos, alertas de insuficiencia, simulación de nuevos compromisos, dinero libre vs reservado, prioridades de recuperación y obligaciones legales registradas. No calificación crediticia ni predicción de quiebra.
- Smart Business/Payroll: gastos operacionales, retiros, inventario, proveedores, cobros, planificación de nómina y obligaciones patronales. Procesamiento de nómina y cumplimiento fiscal sujetos a validación e integraciones adicionales.
- Smart Insights/Reports: explicar cálculos verificables, reportes por espacio personal/negocio/terceros, conciliación, reportes contables, alertas y auditoría. IA opcional para explicación; no inventar ni cambiar cifras.
- Espacios financieros y permisos: múltiples espacios por usuario, posibles colaboradores con roles explícitos. No duplicar saldos en consolidación; RLS y mínimo privilegio. No incluir datos financieros privados de la usuaria como datos de ejemplo en el repositorio.

## Fase inicial en esta rama
- Motor puro de propuestas adaptativas y reserva contributiva manual en smart-finance.js.
- Pruebas unitarias en smart-finance-tests.cjs (node smart-finance-tests.cjs).
- Vista experimental enlazada desde Inicio. Permite cambiar perfil, introducir cuentas y metas, anticipar próximas cuotas, simular reserva contributiva y redistribución. No guarda nada ni mueve dinero. La frecuencia se registra para mostrarla, no expande recurrencias; el calendario existente se reutilizará en una fase posterior.
- No se modifican las reglas de guardado, sesión, Supabase ni los movimientos de la aplicación existente. No se ha integrado la rama local de Plaid: no se encontró una rama remota con ese nombre.

## Siguientes entregas y criterios de aceptación
1. Integrar cambios con la rama real de Plaid; probar OAuth real/móvil, disponibilidad bancaria, conciliación e idempotencia en entorno controlado.
2. Persistir configuración por usuario a través del mecanismo actual o migraciones aditivas revisadas; compatibilidad de respaldos y protección de versiones anteriores. Probar aislamiento, conflictos de revisión, recuperación, reinicio individual y cuentas existentes.
3. Onboarding completo para cuentas nuevas, sin buckets predeterminados obligatorios y sin alterar los usuarios anteriores. Guardar únicamente tras consentimiento.
4. Integrar reservas y calendario existentes en el motor, fechas y recurrencias, sub-buckets, protección de sueldo configurable, transferencias pendientes y aprobación. Los importes exactos de una propuesta no siempre pueden representarse por porcentajes en puntos básicos; guardar asignaciones exactas en centavos con validación independiente y mantener la compatibilidad histórica.
5. Fondos administrados y reportes, después escenarios, contribuciones, metas y alertas. Separar reembolsos de ingresos; reconciliar ambos lados de una transferencia.
6. Diseñar espacios, negocios y nómina con requisitos de jurisdicción y permisos. 
7. Ejecutar pruebas lógicas, navegador/móvil, Supabase local con usuarios ficticios y pruebas de migración. Revisar PR antes de fusionar. No usar cuentas reales en pruebas automatizadas. No desplegar ni modificar la base de producción desde esta rama sin verificar compatibilidad.

## Invariantes
No asignar fondos de terceros a metas propias. No contar ingresos, reservas, transferencias ni gastos dos veces. No cambiar balances por una simulación. No usar estimaciones como saldos confirmados. No prometer transferencias instantáneas ni disponibilidad bancaria. Conservar datos históricos y acceso de terceros. Las reservas no pueden exceder fondos disponibles sin mostrar un déficit explícito.

## Segunda fase: configuración por usuario (rama experimental)
- `index.html` incorpora Smart Setup como diálogo de la aplicación autenticada. Una sesión nueva sin fila guardada recibe la opción de configuración inicial; se puede cerrar. Los perfiles se combinan. No se impone un modelo a usuarios existentes.
- Opcionalmente se crean buckets virtuales sugeridos con saldo cero, tras confirmación explícita. El 100% queda en Ingresos hasta configurar el reparto. No se abren cuentas bancarias reales.
- El campo opcional `smartFinance` se valida y se incluye en el JSON de usuario mediante `save()` y el mecanismo existente de revisión, borrador y sincronización. Se conservan los registros anteriores. Respaldos antiguos conservan la configuración cuando las cuentas coinciden; se descartan vínculos a cuentas que no coinciden. El reinicio completo la elimina.
- La propuesta usa los saldos registrados menos transferencias salientes pendientes, las recurrencias del calendario hasta el horizonte configurado y reservas protegidas adicionales. Aún no registra la propuesta como movimiento ni clasifica automáticamente ingresos externos. Los porcentajes habituales y los reportes antiguos todavía no aplican las reglas de fondos administrados globalmente.
- Las estimaciones de contribuciones son manuales, separadas de Seguro Social y Medicare; no hay motor fiscal por jurisdicción todavía. El cálculo de reservas contributivas no crea cuotas automáticamente.
- BLOQUEO DE PUBLICACIÓN: un cliente antiguo puede eliminar `smartFinance` al guardar. Se necesita una protección de compatibilidad del JSON en PostgreSQL (conservar el campo o rechazar actualizaciones que lo omitan cuando ya existe; permitir reinicio explícito con null), validar RLS y respaldos, revisar la integración Plaid que no está en la rama remota, probar navegador, sesión, Supabase local y sincronización. No se ha aplicado ninguna migración ni se ha probado guardado real. Los tests de lógica no sustituyen esas pruebas.
- Pruebas: `node smart-finance-tests.cjs` y `node smart-setup-tests.cjs`.
