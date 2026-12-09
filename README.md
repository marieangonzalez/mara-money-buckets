# Money Smart Buckets

Aplicación para gestionar cuentas, movimientos y metas financieras con autenticación y sincronización mediante Supabase.

## Diseño y funciones

- Inicio con accesos directos a buckets, ingresos, gastos y metas. Conserva la paleta, los fondos, las cuatro ilustraciones originales y las tipografías Quicksand y DynaPuff. Las fuentes y sus licencias se incluyen en `fonts/`.
- Cuatro vistas: Inicio, Cuentas y movimientos, Reportes y Configuración. Se conserva el mismo origen y enlace de la aplicación; la navegación funciona dentro del mismo documento.
- Tarjetas de buckets con colores, saldo registrado, saldo previsto, porcentaje, barra de reparto y botón Gestionar. El formulario de creación queda sobre las tarjetas.
- El modal de gestión permite editar el nombre, el porcentaje y la cuenta que recibe o cede la diferencia. El total se mantiene en 100 %. Las entradas históricas conservan sus repartos originales.
- Confirmación de eliminación dentro del modal: redistribución de porcentaje y elección independiente del destino del saldo. Puede trasladarse a otro bucket o conservarse en el histórico. El último bucket puede eliminarse conservando su identidad y saldo históricos; el siguiente bucket nuevo recibe el 100 % del reparto.
- Reportes separados para cuentas activas y cuentas eliminadas con movimientos. El histórico incluye identificadores para distinguir nombres reutilizados. Las cuentas eliminadas no aparecen en el análisis, pero sus movimientos conservan su efecto sobre los saldos activos.
- Configuración con el reparto actual y categorías, respaldo/importación y reinicio voluntario individual. Se mantienen las tarjetas de crédito y las finanzas de pareja existentes. El crédito aparece en Reportes.
- Planificador de metas por usuario con ingreso disponible por semana, cada dos semanas, mes, trimestre o año, aportes periódicos y metas por importe pendiente y plazo. Calcula un reparto que suma 100 %, asigna el restante al bucket elegido y requiere pulsar Aplicar para guardarlo.
- Presupuesto compartido con aportes propios, aportes de otra persona y responsabilidades presupuestadas en frecuencias independientes. Muestra el margen por el periodo elegido sin sumar el dinero de otra persona al ingreso propio. Los planes sin fondos suficientes no se pueden aplicar.
- Los ingresos destinados a una cuenta pueden registrarse completos allí, sin aplicar el reparto personal. El siguiente registro vuelve al modo de reparto habitual.
- Carga de borradores de metas por nombre de cuenta. Cargar y calcular no guarda; aplicar actualiza únicamente el plan, los destinos y el reparto futuro de la sesión actual. Los borradores personales con importes privados no se incluyen en este repositorio.

## Datos y seguridad

La aplicación sigue usando el proyecto Supabase, la clave pública, la tabla `mara_money_data` y las sesiones existentes. La actualización funciona con el esquema actual.

Cada cambio confirmado en la interfaz se escribe primero en un borrador del navegador, identificado por usuario, y luego se envía a Supabase. El borrador se recupera al recargar o iniciar sesión con el mismo usuario en ese navegador. Se retira al confirmarse el guardado. Si se pierde la conexión, se puede seguir registrando cambios en el borrador y el envío se reintenta al volver la conexión o al pulsar «Reintentar sincronización». Si el navegador impide escribir el borrador, la aplicación avisa y deja intacto el estado anterior.

La escritura en la nube exige que la revisión `updated_at` coincida con la revisión cargada. Un identificador en el JSON permite reconocer un guardado exitoso cuya respuesta se perdió. En caso de conflicto, la barra de estado ofrece acceso a Respaldo y sesión. Allí se puede descargar el borrador, cargar la versión de la nube previa confirmación y volver a registrar los cambios que falten. Los borradores permanecen en el navegador que los creó hasta sincronizarlos o descartarlos. Las distintas pestañas conservan sus borradores por separado.

Los índices de cuentas permanecen estables aunque se eliminen o se reutilicen nombres. El formato de respaldo v1 conserva su compatibilidad. Los repartos anteriores y los repartos programados existentes se conservan. Editar el reparto actual se aplica a los ingresos futuros.

goalPlan es un campo opcional del JSON de cada usuario. Los datos anteriores se cargan con ese campo nulo. El cálculo anualiza frecuencias usando 52 semanas, 26 periodos de dos semanas, 12 meses o 4 trimestres. Para una meta divide el importe pendiente entre los meses indicados, sin intereses. Los porcentajes se redondean a dos decimales y los importes mensuales son promedios, no un calendario exacto de cobros. Los datos e importes del usuario nunca se usan como valores predeterminados globales. El historial de aportes y pagos de pareja se conserva; el presupuesto mostrado proviene de su plan personal, no de cifras fijas incluidas en el código.

El reinicio exige sincronización completa, respaldo actualizado, comprobación de descarga por el usuario y confirmación escrita REINICIAR. Un cambio de datos o de sesión invalida la confirmación. Poner balances a cero afecta al registro bancario; eliminar movimientos incluye movimientos de tarjetas y pareja; el reinicio completo conserva acceso y contraseña y deja la aplicación sin buckets.

## Validación

- test.cjs comprueba la lógica, los flujos de cuentas y reinicios, y el guardado simulado.
- session-tests.cjs comprueba la separación de sesiones y borradores, las respuestas atrasadas, los conflictos, la recuperación tras recargar y la falta de espacio local.
- goal-tests.cjs: 21 comprobaciones del cálculo por metas, frecuencias, presupuesto compartido, redondeo, exceso de gasto, carga de borradores, separación de aportes externos, aplicación explícita, preservación de repartos anteriores y bloqueo si cambia de usuario.
- visual-tests.cjs comprueba imágenes, fuentes, navegación, tarjetas, modales, planificador, teclado y límites de pantalla en ventanas de 320, 390, 768 y 1440 píxeles mediante Chromium.
- local-tests/integration.cjs prueba los flujos financieros y la sincronización contra Auth y PostgreSQL/RLS de una instancia local independiente de Supabase. Usa cuentas ficticias y comprueba que el reinicio individual conserva los datos y el acceso del segundo usuario.

Las pruebas nunca usan cuentas reales. test-assets.cjs sirve los estilos e imágenes de forma aislada; las pruebas simuladas bloquean Supabase. La integración rechaza cualquier API_URL diferente de http://127.0.0.1:54321 y no usa claves de administración. Las imágenes y las fuentes se verifican sin sustituir las credenciales de producción.

## Repetir las pruebas

Instalar las dependencias fijadas con npm ci dentro de local-tests. run-local.ps1 inicia solo los servicios locales necesarios y ejecuta la integración. Los demás programas aceptan TEST_BROWSER para localizar Chrome/Chromium y PLAYWRIGHT_MODULE para reutilizar Playwright. visual-tests.cjs también acepta VISUAL_OUTPUT. npm stop desde local-tests detiene el entorno y conserva sus datos.
