# Money Smart Buckets

Aplicación con el diseño del archivo académico adjunto por su autora y el motor de autenticación y guardado existente de Supabase.

## Diseño y funciones

- Inicio con el encabezado, la carterita, las ilustraciones de ingresos/gastos/ahorros, la explicación de buckets, el consejo financiero y el acceso para comenzar, recuperados de los archivos originales.
- Cuatro vistas: Inicio, Cuentas y movimientos, Reportes y Configuración. Se conserva el mismo origen y enlace de la aplicación; la navegación funciona dentro del mismo documento.
- Tarjetas de buckets con colores, saldo registrado, saldo previsto, porcentaje, barra de reparto y botón Gestionar. El formulario de creación queda sobre las tarjetas.
- Modal de gestión de la tarea: nombre, porcentaje y cuenta que recibe o cede la diferencia. El total se mantiene en 100 %. Las entradas históricas conservan sus repartos originales.
- Confirmación de eliminación dentro del modal: redistribución de porcentaje y elección independiente del destino del saldo. Puede trasladarse a otro bucket o conservarse en el histórico. El último bucket puede eliminarse conservando su identidad y saldo históricos; el siguiente bucket nuevo recibe el 100 % del reparto.
- Reportes separados para cuentas activas y cuentas eliminadas con movimientos. El histórico incluye identificadores para distinguir nombres reutilizados. Las cuentas eliminadas no aparecen en el análisis, pero sus movimientos conservan su efecto sobre los saldos activos.
- Configuración con el reparto actual y categorías, respaldo/importación y reinicio voluntario individual. Se mantienen las tarjetas de crédito y las finanzas de pareja existentes. El crédito aparece en Reportes.
- Formulario de sugerencias de la tarea, guardado solo en este navegador y separado por usuario. No envía mensajes ni correos. Sus campos se limpian al cambiar de sesión.
- Planificador de metas por usuario: ingreso disponible por semana, cada dos semanas, mes, trimestre o año; aportes periódicos y metas por importe pendiente/plazo. Presenta una propuesta que suma 100 %, asigna el restante al bucket elegido y requiere pulsar Aplicar para guardarla. No impone porcentajes iguales ni recomendaciones universales.
- Presupuesto compartido con aportes propios, aportes de otra persona y responsabilidades presupuestadas en frecuencias independientes. Muestra el margen por el periodo elegido sin sumar el dinero de otra persona al ingreso propio. Los planes sin fondos suficientes no se pueden aplicar.
- Los ingresos destinados a una cuenta pueden registrarse completos allí, sin aplicar el reparto personal. El siguiente registro vuelve al modo de reparto habitual.
- Carga de borradores de metas por nombre de cuenta. Cargar y calcular no guarda; aplicar actualiza únicamente el plan, los destinos y el reparto futuro de la sesión actual. Los borradores personales con importes privados no se incluyen en este repositorio.

Los archivos originales del proyecto académico no se modificaron. Las imágenes se copiaron sin cambios visuales; el nombre de ahorros.png se normalizó a minúsculas para funcionar también en el hosting sensible a mayúsculas. Bootstrap 5.3.3 y las fuentes Quicksand/DynaPuff se mantienen como en la referencia.

## Datos y seguridad

La referencia académica guardaba en localStorage; esa parte no se sustituyó en la aplicación real. Se conserva el proyecto Supabase, su clave pública, la tabla mara_money_data y las sesiones existentes. No hay migraciones para producción, usuarios nuevos de producción ni reinicios ejecutados por el despliegue.

El guardado usa el usuario de la sesión y control de versión updated_at. Los índices de cuentas permanecen estables aunque se eliminen o se reutilicen nombres. Los respaldos v1 y un respaldo local antiguo se validaron sin modificarlos. Los repartos anteriores y los repartos programados existentes se conservan; editar el reparto actual no recalcula ingresos pasados.

goalPlan es un campo opcional del JSON de cada usuario. Los datos anteriores se cargan con ese campo nulo. El cálculo anualiza frecuencias usando 52 semanas, 26 periodos de dos semanas, 12 meses o 4 trimestres. Para una meta divide el importe pendiente entre los meses indicados, sin intereses. Los porcentajes se redondean a dos decimales y los importes mensuales son promedios, no un calendario exacto de cobros. Los datos e importes del usuario nunca se usan como valores predeterminados globales. El historial de aportes y pagos de pareja se conserva; el presupuesto mostrado proviene de su plan personal, no de cifras fijas incluidas en el código.

El reinicio exige sincronización completa, respaldo actualizado, comprobación de descarga por el usuario y confirmación escrita REINICIAR. Un cambio de datos o de sesión invalida la confirmación. Poner balances a cero afecta al registro bancario; eliminar movimientos incluye movimientos de tarjetas y pareja; el reinicio completo conserva acceso y contraseña y deja la aplicación sin buckets.

## Validación

- test.cjs: 17 comprobaciones de lógica, 7 de interfaz y 3 de guardado simulado.
- session-tests.cjs: 8 comprobaciones de avisos de sesión, respuestas atrasadas y conflictos de sincronización.
- goal-tests.cjs: 21 comprobaciones del cálculo por metas, frecuencias, presupuesto compartido, redondeo, exceso de gasto, carga de borradores, separación de aportes externos, aplicación explícita, preservación de repartos anteriores y bloqueo si cambia de usuario.
- visual-tests.cjs: 104 comprobaciones de imágenes, navegación, tarjetas, modales, planificador, teclado y límites de pantalla en ventanas de 320, 390, 768 y 1440 píxeles. Se inspeccionaron las capturas. No equivale a una prueba en dispositivos físicos.
- local-tests/integration.cjs: 20 comprobaciones contra Auth y PostgreSQL/RLS reales de una instancia local independiente de Supabase sobre Docker/WSL 2. Incluyen dos usuarios ficticios, aislamiento, cambio de propietario rechazado, conflictos, creación y gestión desde tarjetas, porcentajes actuales sin perder repartos antiguos, traslado de saldo, histórico CSV, sugerencias, metas privadas persistidas tras recargar, aportes completos a una cuenta y reinicio con respaldo que conserva al otro usuario y la contraseña.

Las pruebas nunca usan cuentas reales. test-assets.cjs sirve los estilos e imágenes de forma aislada; las pruebas simuladas bloquean Supabase. La integración rechaza cualquier API_URL diferente de http://127.0.0.1:54321 y no usa claves de administración. Las imágenes y las fuentes se verifican sin sustituir las credenciales de producción.

## Repetir las pruebas

Instalar las dependencias fijadas con npm ci dentro de local-tests. run-local.ps1 inicia solo los servicios locales necesarios y ejecuta la integración. Los demás programas aceptan TEST_BROWSER para localizar Chrome/Chromium y PLAYWRIGHT_MODULE para reutilizar Playwright; visual-tests.cjs también acepta VISUAL_OUTPUT. npm stop desde local-tests detiene el entorno sin solicitar borrado de sus datos.

El hosting se mantiene. Publicar código no ejecuta un reinicio financiero ni cambia los registros guardados. La actualización del enlace principal de Cloudflare requiere acceso al panel del proyecto; la sesión de ese panel estaba pendiente de autenticación del usuario.
