# Money Smart Buckets

La integración **local de Plaid Sandbox** está documentada en [Configuración privada y uso](local-tests/PLAID-SANDBOX.md), con sus [resultados de pruebas](local-tests/PLAID-RESULTS.md). No requiere modificar Supabase de producción ni publicar la aplicación.

Aplicación para gestionar cuentas, movimientos y metas financieras con autenticación y sincronización mediante Supabase.

## Diseño y funciones

- Inicio con accesos directos a buckets, ingresos, gastos y metas. Conserva la paleta, los fondos, las cuatro ilustraciones originales y las tipografías Quicksand y DynaPuff. Las fuentes y sus licencias se incluyen en `fonts/`.
- El menú principal ofrece Inicio, Cuentas y movimientos, Calendario de pagos, Reportes y Configuración. La navegación funciona dentro del mismo documento.
- Tarjetas de buckets con colores, saldo registrado, saldo previsto, porcentaje, barra de reparto y botón Gestionar. El formulario de creación queda sobre las tarjetas.
- El modal de gestión permite editar el nombre, el porcentaje y la cuenta que recibe o cede la diferencia. El total se mantiene en 100 %. Las entradas históricas conservan sus repartos originales.
- Confirmación de eliminación dentro del modal: redistribución de porcentaje y elección independiente del destino del saldo. Puede trasladarse a otro bucket o conservarse en el histórico. El último bucket puede eliminarse conservando su identidad y saldo históricos; el siguiente bucket nuevo recibe el 100 % del reparto.
- Reportes separados para cuentas activas y cuentas eliminadas con movimientos. El histórico incluye identificadores para distinguir nombres reutilizados. Las cuentas eliminadas no aparecen en el análisis, pero sus movimientos conservan su efecto sobre los saldos activos.
- Configuración con el reparto actual y categorías, respaldo/importación y reinicio voluntario individual. Se mantienen las tarjetas de crédito y las finanzas de pareja existentes. El crédito aparece en Reportes.
- Planificador de metas por usuario con ingreso disponible por semana, cada dos semanas, mes, trimestre o año, aportes periódicos y metas por importe pendiente y plazo. Calcula un reparto que suma 100 %, asigna el restante al bucket elegido y requiere pulsar Aplicar para guardarlo.
- Presupuesto compartido con aportes propios, aportes de otra persona y responsabilidades presupuestadas en frecuencias independientes. Muestra el margen por el periodo elegido sin sumar el dinero de otra persona al ingreso propio. Los planes sin fondos suficientes no se pueden aplicar.
- Los ingresos destinados a una cuenta pueden registrarse completos allí, sin aplicar el reparto personal. El siguiente registro vuelve al modo de reparto habitual.
- Carga de borradores de metas por nombre de cuenta. Cargar y calcular no guarda; aplicar actualiza únicamente el plan, los destinos y el reparto futuro de la sesión actual. Los borradores personales con importes privados no se incluyen en este repositorio.
- Calendario de pagos con tabla horizontal, búsqueda y filtros por estado, categoría y cuenta bancaria. Se puede ordenar por vencimiento, cantidad o categoría. La casilla de pago pide confirmación, guarda cada ocurrencia en el historial y avanza el vencimiento si es recurrente. El historial se puede consultar por mes y año. Los gastos bancarios se registran en su propio formulario.
- El resumen del calendario incluye los pendientes hasta el fin del mes, con vencimientos anteriores, los pagos registrados en el mes, los próximos siete días incluyendo hoy y lo que falta reservar según el saldo registrado en cada cuenta.
- En el historial se puede corregir la fecha real o el importe de un pago. Al eliminar el último pago de un calendario que mantiene la misma programación, el vencimiento vuelve a quedar pendiente y los pagos anteriores se conservan. La confirmación indica si se restaurará el vencimiento.

## Datos y seguridad

La aplicación usa el mismo proyecto Supabase, la clave pública, la tabla `mara_money_data` y las sesiones existentes. Antes de publicar el calendario, se instala la regla `protect_money_calendar_format` de la [migración](local-tests/supabase/migrations/20261209122338_protect_calendar_format.sql). La regla rechaza escrituras de formatos anteriores en cuentas que ya tienen calendario o historial. La migración crea una función y un disparador, sin reescribir filas.

Cada cambio confirmado en la interfaz se escribe primero en un borrador del navegador, identificado por usuario, y luego se envía a Supabase. El borrador se recupera al recargar o iniciar sesión con el mismo usuario en ese navegador. Se retira al confirmarse el guardado. Si se pierde la conexión, se puede seguir registrando cambios en el borrador y el envío se reintenta al volver la conexión o al pulsar «Reintentar sincronización». Si el navegador impide escribir el borrador, la aplicación avisa y deja intacto el estado anterior.

La escritura en la nube exige que la revisión `updated_at` coincida con la revisión cargada. Un identificador en el JSON permite reconocer un guardado exitoso cuya respuesta se perdió. En caso de conflicto, la barra de estado ofrece acceso a Respaldo y sesión. Allí se puede descargar el borrador, cargar la versión de la nube previa confirmación y volver a registrar los cambios que falten. Los borradores permanecen en el navegador que los creó hasta sincronizarlos o descartarlos. Las distintas pestañas conservan sus borradores por separado.

Los índices de cuentas permanecen estables aunque se eliminen o se reutilicen nombres. La primera responsabilidad o entrada de historial guarda la cuenta en el formato v2, que se mantiene tras un reinicio. Actualiza cualquier pestaña antigua de tu cuenta para seguir guardando cambios. Si importas un respaldo anterior al calendario, se conservan los datos de calendario ausentes del archivo. Se desvinculan las cuentas cuya identidad no coincida. Los repartos anteriores y programados existentes se conservan. Editar el reparto actual se aplica a los ingresos futuros.

goalPlan es un campo opcional del JSON de cada usuario. Los datos anteriores se cargan con ese campo nulo. El cálculo anualiza frecuencias usando 52 semanas, 26 periodos de dos semanas, 12 meses o 4 trimestres. Para una meta divide el importe pendiente entre los meses indicados, sin intereses. Los porcentajes se redondean a dos decimales y los importes mensuales son promedios, no un calendario exacto de cobros. Los datos e importes del usuario nunca se usan como valores predeterminados globales. El historial de aportes y pagos de pareja se conserva; el presupuesto mostrado proviene de su plan personal, no de cifras fijas incluidas en el código.

El reinicio exige sincronización completa. Al confirmar los balances a $0, la aplicación solicita la descarga automática del respaldo y archiva el historial bancario. Las tarjetas, finanzas de pareja y el calendario se conservan. Eliminar movimientos o reiniciar toda la cuenta exige descargar un respaldo, comprobarlo y escribir REINICIAR. Eliminar movimientos conserva las responsabilidades y su historial. El reinicio completo incluye el calendario y conserva el acceso y la contraseña.

## Validación

- test.cjs comprueba la lógica, los flujos de cuentas y reinicios, y el guardado simulado.
- session-tests.cjs comprueba la separación de sesiones y borradores, las respuestas atrasadas, los conflictos, la recuperación tras recargar y la falta de espacio local.
- goal-tests.cjs: 21 comprobaciones del cálculo por metas, frecuencias, presupuesto compartido, redondeo, exceso de gasto, carga de borradores, separación de aportes externos, aplicación explícita, preservación de repartos anteriores y bloqueo si cambia de usuario.
- bill-tests.cjs comprueba fechas, recurrencias, cobertura, estados, categorías e historial de pagos.
- visual-tests.cjs comprueba imágenes, fuentes, navegación, tarjetas, modales, planificador, teclado y límites de pantalla en ventanas de 320, 390, 768 y 1440 píxeles mediante Chromium.
- local-tests/integration.cjs prueba los flujos financieros y la sincronización contra Auth y PostgreSQL/RLS de una instancia local independiente de Supabase. Usa cuentas ficticias y comprueba que el reinicio individual conserva los datos y el acceso del segundo usuario.

Las pruebas nunca usan cuentas reales. test-assets.cjs sirve los estilos e imágenes de forma aislada; las pruebas simuladas bloquean Supabase. La integración rechaza cualquier API_URL diferente de http://127.0.0.1:54321 y no usa claves de administración. Las imágenes y las fuentes se verifican sin sustituir las credenciales de producción.

## Preparación de Plaid Production

La [revisión final de seguridad](local-tests/FINAL-SECURITY-REVIEW.md) contiene las correcciones, pruebas finales, recuperación de conexiones y el orden de publicación. Sustituye las conclusiones de la validación anterior. La publicación y el piloto real siguen pendientes.

La rama `feature/plaid-production-preparation` añade una función independiente para producción, deshabilitada por defecto en cliente y servidor, con autorización por UUID, retorno OAuth y protección contra conexiones repetidas. Solo utiliza Transactions y Balance; las cuentas manuales y la revisión explícita de movimientos se conservan.

Los resultados y límites de la validación local están en [PLAID-PRODUCTION-RESULTS.txt](local-tests/PLAID-PRODUCTION-RESULTS.txt). La guía privada está en `local-tests/private/PRODUCCION-CONFIGURACION.txt`, ignorada por Git junto con las capturas. Las pruebas bancarias de servidor usan claves generadas por el stack local en memoria y HTTP Plaid simulado. No implican despliegue ni validación bancaria real.

## Repetir las pruebas

Instalar las dependencias fijadas con npm ci dentro de local-tests. run-local.ps1 inicia solo los servicios locales necesarios y ejecuta la integración. Los demás programas aceptan TEST_BROWSER para localizar Chrome/Chromium y PLAYWRIGHT_MODULE para reutilizar Playwright. visual-tests.cjs también acepta VISUAL_OUTPUT. npm stop desde local-tests detiene el entorno y conserva sus datos.
