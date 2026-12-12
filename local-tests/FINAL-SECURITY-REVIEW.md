# Revisión final de seguridad — 2026-12-11

Rama: `feature/plaid-production-preparation`. Resultado: satisfactoria para un
commit de preparación con producción apagada. La activación real queda pendiente
de las verificaciones operativas enumeradas abajo. Este informe sustituye las
conclusiones de `PLAID-PRODUCTION-RESULTS.txt`, que describe la iteración anterior.

## Controles revisados

1. Cliente: `bankProductionEnabled=false`. Servidor: requiere expresamente
   `PLAID_PRODUCTION_ENABLED=true`, `PLAID_ENV=production` y proyecto HTTPS válido.
   Sandbox falla cerrado si se aloja fuera del stack local.
2. Todas las acciones de producción validan Bearer con Auth `/auth/v1/user` y
   comparan el usuario con `PLAID_PRODUCTION_USER_ID`, no vacío, antes de acceder
   a datos o Plaid. Rechazan usuarios anónimos. CORS no es la autorización:
   las solicitudes directas sin Origin de un segundo usuario también se rechazan.
   No se leyó ni configuró el UUID real: debe comprobarse privadamente al activar.
3. Consultas de servidor limitadas al usuario autenticado; nunca se acepta un
   `user_id` del cuerpo. RLS activa y permisos de tabla/RPC revocados a PUBLIC,
   anon y authenticated. Tokens cifrados con AES-256-GCM; clave solo en servidor;
   token y cursor excluidos de las respuestas. El frontend limpia datos al cerrar
   sesión y descarta callbacks de otra sesión. Las pruebas locales verifican RLS
   de datos financieros y denegación de acceso a las tablas bancarias.
4. Las dos migraciones Plaid crean tablas y RPC independientes. No ejecutan
   DELETE, TRUNCATE, DROP ni UPDATE sobre datos existentes al aplicarse. El UPDATE
   financiero dentro de la RPC solo se ejecuta ante clasificación expresa, con
   revisión financiera y bancaria coincidentes; un conflicto revierte todo.
   Sync no cambia saldos manuales ni movimientos/calendarios/configuración.
   No reaplicar las migraciones ni usar reset; comprobar historial y esquema
   remoto antes de una futura aplicación autorizada.
5. `.env` y variantes, directorios privados, capturas, dependencias y formatos
   comunes de claves/credenciales están ignorados. Solo se versionan plantillas
   `.env.example` vacías y fixtures ficticios. Las imágenes de diseño siguen
   versionadas. Se revisa el índice Git antes del commit; los ignores no sustituyen
   esa inspección ni retirarían un secreto previamente versionado.
6. OAuth usa origen HTTPS canónico y ruta fija, sin destino tomado de la solicitud.
   Rechaza rutas con autoridad, escape, query, fragmento o segmentos `..`/`.`.
   El frontend exige usuario, modo, caducidad y ruta coincidentes, conserva el
   mismo link_token y entrega receivedRedirectUri a Plaid. No redirige a URLs de
   entrada. Se prueba por interceptación la ruta HTTPS de un sitio de proyecto
   GitHub Pages: `/mara-money-buckets/index.html`.
7. Reserva atómica antes del intercambio; impide intercambios repetidos y nuevas
   sesiones Link si existen reservas pendientes. Conserva un token cifrado de
   recuperación antes de verificar la institución. Ahora `disconnect` también
   permite revocar un Item `verification_required` que tenga token, con la misma
   autorización por UUID. La reserva de institución se conserva tras revocar.
8. Link solicita únicamente `products:['transactions']`. Balance se consulta por
   `/accounts/balance/get`; no se añaden Auth, Identity, Assets, Investments,
   Liabilities, Transfer, Statements ni Refresh.
9. Registro manual, buckets, metas, calendarios y respaldo disponibles para todos;
   ninguna función manual depende de habilitar Plaid.
10. `deno check` con Deno 2.9.9 pasó para ambas Edge Functions. Se corrigieron dos
    accesos a `e.code` sin estrechar el tipo unknown. La plantilla de despliegue
    usa `verify_jwt=false`: el gateway legacy puede rechazar JWT asimétricos antes
    del handler. La autenticación sigue siendo obligatoria dentro del handler y
    se verifica contra Auth, no se decodifica ni se confía en un JWT del cliente.

## Pruebas finales

- Production: 52 comprobaciones, Auth/PostgreSQL locales reales y todo HTTP Plaid
  interceptado. Incluye UUID para cada acción sin Origin, retorno inseguro,
  concurrencia, permisos, cifrado, recuperación y bloqueo de nuevos intentos.
- Core: 20; Sandbox REST: 11; integración bancaria local: 34; OAuth Chromium: 13.
- Aplicación: 22 pruebas, 7 UI y 3 nube; sesiones: 15; metas: 21; calendario: PASS;
  visuales: 484 en 320/390/768/1440 px; integración financiera local: 63.
- Deno check de ambas funciones: PASS. `git diff --check`: PASS.

Las primeras ejecuciones de integración no accedieron al stack desde el sandbox;
se repitieron con acceso autorizado al stack local y pasaron. Hubo una respuesta
transitoria inesperada de Auth local durante una repetición de Production; la
repetición final completa pasó. Node avisa de inferencia ESM del `.ts`; no es un
error del runtime Deno. No se desplegó ni se probó el gateway alojado realmente.

## Recuperación y revocación sin crear Items nuevos

1. Ante timeout, respuesta perdida, reserva o `verification_required`, detener
   nuevos intentos Link. Consultar `list` con la misma sesión autorizada. No borrar
   filas, reservas, claves ni tokens. No volver a intercambiar el public_token.
2. Si el Item ya está conectado, reutilizarlo con sync. No reconectarlo para
   comprobarlo. Si necesita reautenticación, detenerse: update mode aún no existe.
3. Si hay un token cifrado en la reserva y se quiere revocar, enviar a esta misma
   API autenticada `{action:'disconnect',item_id:ID_DE_LA_RESERVA}`. No enviar ni
   extraer access_token en el navegador. La API llama `/item/remove`; si Plaid ya
   lo considera eliminado, confirma la revocación local. Si falla la persistencia,
   repetir disconnect sobre el mismo Item, nunca crear otro. Mantener las banderas
   del cliente apagadas durante mantenimiento; el servidor exige su configuración
   válida y el UUID autorizado para esta operación.
4. Si se perdió el token durante la ventana entre intercambio y persistencia,
   revisar privadamente Activity/Usage del Dashboard y acudir a soporte Plaid para
   localizar y revocar el Item sin token. El Dashboard permite investigar el Item;
   no se asume que tenga un botón para recuperar o revocar cualquier token.
   Mantener la reserva hasta confirmación del proveedor. Nunca registrar tokens
   recuperados en logs, Git, tickets públicos ni capturas compartidas.
5. Solo tras comprobar la revocación, un operador podrá cerrar una reserva sin
   token, preservando su institución como bloqueada y usando revisión coincidente.
   No hay API pública para borrar reservas ni desbloquear instituciones. Esta
   revisión no realizó ninguna de esas operaciones en producción.
6. El Trial cuenta diez Items creados: `/item/remove` NO repone el cupo. Llevar un
   inventario privado y no hacer pruebas por reconexión. La ventana distribuida
   intercambio/persistencia no puede eliminarse con una transacción PostgreSQL.

## Orden de publicación futura

1. Obtener autorización de publicación; revisar commit y respaldo privado del
   esquema/datos existentes, historial de migraciones, RLS de mara_money_data,
   UUID real y condiciones/cupo Trial. Confirmar disponibilidad de bancos y de
   Balance/Transactions con Plaid; el directorio no garantiza acceso.
2. Confirmar URL canónica de Pages, por ejemplo
   `https://marieangonzalez.github.io/mara-money-buckets/index.html` si esa es la
   ruta publicada. Si se usa la ruta terminada en `/`, configurarla exactamente
   igual en todas partes. Registrar ese retorno HTTPS en Plaid y las URLs de
   autenticación necesarias en Supabase, sin comodines. La prueba interceptada
   no demuestra que Pages ni OAuth bancario estén configurados.
3. Preparar secretos exclusivamente en servidor: credenciales Production, clave
   aleatoria de 32 bytes con respaldo cifrado separado, UUID, origen y ruta.
   Mantener servidor false y cliente false. Nunca cambiar la clave de tokens sin
   un plan de recifrado/recuperación.
4. Con autorización específica, aplicar únicamente la migración Production nueva
   tras verificar dependencias y ausencia de objetos conflictivos. No aplicar la
   copia de esquema local ni migraciones Sandbox a producción. No reset ni db push
   indiscriminado. Verificar permisos/RLS y conservación de datos.
5. Desplegar solo plaid-production con la configuración revisada del gateway;
   mantener PLAID_PRODUCTION_ENABLED=false. Probar preflight y rechazo 403 sin
   invocar Plaid. Verificar que el entorno aloje las variables esperadas.
6. Publicar frontend todavía false, con destino de Pages revisado para excluir
   archivos privados. Validar login, funcionamiento manual, respaldo y móvil.
7. Para el piloto expresamente autorizado, habilitar servidor conservando cliente
   false. Validar sin llamadas a Plaid: sin JWT, JWT inválido, usuario distinto y
   `list` del autorizado. Comprobar las respuestas reales a través del gateway.
   Si falla alguna comprobación, apagar servidor y detenerse.
8. Solo después habilitar frontend y autorizar un único intento bancario. Probar
   retorno OAuth en la misma pestaña, comprobar el Item y persistencia antes de
   sincronizar. Un fallo requiere el procedimiento de recuperación, no otro Link.
9. Vigilar cupo y errores; para detener el piloto apagar primero servidor y después
   cliente. Apagar no revoca Items existentes: si se requiere revocación, ejecutar
   mantenimiento autenticado controlado y comprobarla antes de apagar. Conservar
   tablas, movimientos y clave para recuperar; no revertir con DROP ni borrar datos.

Pendientes: configuración y esquema remotos, gateway alojado, OAuth bancario real,
retorno móvil/otra pestaña, respaldo y rotación de clave, soporte bancario/cupo y
operación sin update mode. Todo quedó apagado; no hubo push, merge, despliegue,
migraciones remotas, cambios en Supabase de producción ni consumo Plaid real.

Fuentes oficiales consultadas:
- https://supabase.com/docs/guides/functions/auth
- https://supabase.com/kb/troubleshooting/edge-function-401-error-response
- https://supabase.com/docs/guides/auth/signing-keys
- https://plaid.com/docs/link/oauth/
- https://plaid.com/docs/api/items/
- https://plaid.com/docs/account/billing/
- https://support.plaid.com/hc/en-us/articles/18785119002263-How-do-I-stop-billing-for-Plaid-products-I-m-no-longer-using
