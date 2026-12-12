# Resultados de Plaid local

Ejecución: 10 de diciembre de 2026. Rama `feature/plaid-sandbox-local`.

| Programa | Resultado real | Alcance |
| --- | --- | --- |
| `test.cjs` | PASS: 22 pruebas, 7 verificaciones UI y 3 de guardado | Lógica y flujos existentes; red bloqueada |
| `session-tests.cjs` | PASS: 15 comprobaciones | Sesiones y sincronización simuladas |
| `goal-tests.cjs` | PASS: 21 comprobaciones | Metas y distribución |
| `bill-tests.cjs` | PASS | Calendario, recurrencias e historial; no emite un conteo total |
| `visual-tests.cjs` | PASS: 484 comprobaciones | Diseño a 320, 390, 768 y 1440 píxeles |
| `local-tests/integration.cjs` | PASS: 63 comprobaciones | Auth, PostgreSQL/RLS y flujos financieros anteriores en Supabase local real |
| `local-tests/plaid-core-tests.mjs` | PASS: 20 comprobaciones | Cursores, paginación, reinicio de lote por mutación, límite ante cursor estancado, idempotencia, modificaciones y eliminaciones, pendientes, duplicados, depósitos, transferencias, monedas y vínculos inválidos |
| `local-tests/plaid-rest-tests.mjs` | PASS: 11 comprobaciones | Mismo handler Edge ejecutado por Node 24, Auth/PostgreSQL reales y HTTP Plaid simulado: guardas de entorno/origen, Link token, intercambio, ciphertext persistido, descifrado servidor, balances nulos, paginación, modificaciones, eliminaciones y desconexión |
| `local-tests/plaid-integration.cjs` | PASS: 26 comprobaciones | Edge Function en runtime Docker real, Auth/PostgreSQL reales y Chromium. Usuarios ficticios aislados, denegación de tabla/RPC a clientes, respuestas sin access token, buckets inválidos, revisión obsoleta, carrera concurrente con un solo registro, rollback atómico, segundo usuario intacto, visualización y vinculación, Link con SDK simulado, pantallas de 390/1440 píxeles y limpieza al bloquear sesión |
| CLI `issues --type security --workdir local-tests` | Completo; 0 críticas, 0 advertencias, 1 informativa | `rls_enabled_no_policy` en `bank_sandbox_state`: intencional, sin permisos ni políticas de acceso para `anon`/`authenticated`; solo el servidor usa la tabla |
| `git diff --check` | PASS | Sin errores de espacios en el diff |

Se aplicó únicamente la nueva migración en `127.0.0.1:54322`, sin resetear la base ni borrar filas existentes. Las pruebas conservaron los usuarios y documentos ficticios en local. Las dos migraciones previas ya estaban aplicadas. El CLI `db query --file` rechazó primero la ruta relativa y luego las sentencias múltiples; no aplicó cambios parciales. La migración se instaló correctamente con `migration up`, tras comprobar el historial local.

Las pruebas se repitieron después de los ajustes finales de la interfaz y del control de sesión. El flujo visual de Link y las respuestas de Plaid son simulaciones identificadas expresamente; no se utilizaron credenciales privadas ni se ejecutó una conexión real a Plaid Sandbox. No se verificó conexión a bancos reales, producción, OAuth ni webhooks. Consulta [configuración y limitaciones](PLAID-SANDBOX.md).
