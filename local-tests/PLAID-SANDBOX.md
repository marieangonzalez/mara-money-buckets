# Plaid Sandbox exclusivamente local

Rama: `feature/plaid-sandbox-local`. No se desplegó ninguna función, no se publicó en GitHub Pages y no se contactó Supabase de producción ni bancos reales.

## Configuración privada

Desde la raíz del repositorio, con Docker y Supabase local en funcionamiento:

```powershell
node local-tests/node_modules/supabase/dist/supabase.js migration up --workdir local-tests
```

La migración agrega una tabla independiente y una función de confirmación; no reescribe datos existentes. No uses `db reset`, `--remote`, `db push`, `functions deploy` ni `secrets set` para esta integración.

Crea `local-tests/supabase/functions/.env` copiando los nombres de `.env.example`. Si el archivo ya existe, añade las variables sin reemplazar sus otros valores. Edita el archivo únicamente en tu equipo:

```dotenv
PLAID_ENV=sandbox
PLAID_LOCAL_ONLY=true
PLAID_CLIENT_ID=tu_client_id
PLAID_SANDBOX_SECRET=tu_secret_exclusivo_de_sandbox
PLAID_TOKEN_KEY=tu_clave_aleatoria_base64
```

Genera `PLAID_TOKEN_KEY` como 32 bytes aleatorios codificados en base64. Puedes generarla en una terminal privada con `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64'))"` y pegarla en el archivo. Conserva esa clave: cambiarla impide descifrar los tokens guardados. No pegues credenciales en el chat, HTML, capturas, archivos versionados ni comandos que las incluyan como argumentos. Los archivos `.env` están ignorados por Git; `.env.example` solo contiene nombres y valores vacíos.

En una terminal desde la raíz:

```powershell
node local-tests/node_modules/supabase/dist/supabase.js functions serve --workdir local-tests
```

El runtime carga `supabase/functions/.env`. Reinícialo después de cambiar variables. Si otra terminal ya sirve funciones con `.env.plaid-test`, detenla con Ctrl+C primero: ese archivo de pruebas no contiene credenciales. Se mantiene la verificación JWT del gateway y el código valida además la sesión mediante Auth `/user`.

En otra terminal:

```powershell
node local-tests/serve-sandbox.cjs
```

Abre `http://127.0.0.1:4173`, crea o utiliza un usuario ficticio de Auth local y crea sus buckets. El servidor sustituye en memoria únicamente el endpoint y la clave pública por los de Supabase local; no modifica el HTML del repositorio ni muestra claves administrativas.

En **Configuración → Conexiones bancarias · Sandbox**:

1. Pulsa **Conectar institución ficticia**. Plaid Link carga desde el CDN oficial y solo recibe el Link token temporal. Utiliza exclusivamente las instituciones y credenciales de prueba documentadas en [Plaid Sandbox](https://plaid.com/docs/sandbox/test-credentials/).
2. Pulsa **Sincronizar** para consultar balances y transacciones. La generación inicial de transacciones de Sandbox puede tardar; vuelve a sincronizar cuando estén listas.
3. Selecciona un bucket existente para cada cuenta. Si cambia el nombre o se elimina el bucket, vuelve a vincularlo antes de registrar movimientos.
4. Revisa cada transacción contabilizada. Clasifica expresamente como gasto, ingreso confirmado o transferencia propia; para transferencias elige el otro bucket. También puedes marcar **Ya existe** o **Ignorar**. Las pendientes y eliminadas no pueden registrarse.
5. **Desconectar** revoca el Item en Plaid, elimina su token del documento activo y conserva las transacciones y los movimientos ya registrados. No borra datos históricos ni sincroniza después de desconectar.

## Comportamiento y protección

- Solicitudes REST exclusivamente a `https://sandbox.plaid.com`, con versión de API `2020-09-14`. No se utiliza Plaid MCP ni el SDK servidor de Plaid.
- El servidor rechaza el modo producción, endpoints Supabase externos, orígenes web externos, sesiones inválidas e identificadores que no pertenezcan al usuario autenticado.
- Las credenciales permanecen en las variables del runtime. Los access tokens se cifran mediante AES-256-GCM con un IV nuevo por token. La tabla tiene RLS y deniega acceso a `anon` y `authenticated`; la función RPC solo permite al servidor confirmar cambios. Ninguna respuesta pública incluye tokens de acceso ni cursores.
- El estado bancario está separado del documento financiero. Sincronizar no modifica balances registrados, ingresos, gastos, transferencias, calendario ni reparto futuro. Los usuarios manuales conservan sus flujos existentes.
- `transactions/sync` recorre `has_more`, conserva el cursor solo al confirmar todo el lote y reintenta desde el cursor inicial ante `TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION`. Hay límites de 100 páginas y 3 intentos. Añadidas y modificadas se actualizan por ID; eliminadas se conservan marcadas. Las transiciones pendiente → contabilizada retiran la pendiente de la revisión.
- Registrar requiere confirmación explícita, moneda USD, bucket válido y revisión financiera actual. El registro y la decisión bancaria se confirman en una sola transacción PostgreSQL, con comparación de revisiones. Dos solicitudes simultáneas no pueden registrar dos veces el mismo movimiento. Durante la revisión se bloquean los guardados manuales en la pestaña; otras pestañas quedan protegidas por la revisión remota.
- La revisión bloquea un posible duplicado de igual importe en el bucket y fechas dentro de tres días, incluyendo movimientos manuales y transferencias. Se recomienda marcarlo como existente. La segunda pata de una transferencia propia se marca como existente; no se registra como ingreso.
- Los cambios o eliminaciones posteriores de Plaid no corrigen ni anulan automáticamente los movimientos previamente registrados. Se muestran para revisión manual.
- Los errores no imprimen secretos. Una respuesta perdida se resuelve consultando conexiones y recargando los datos financieros, sin registrar otra vez a ciegas.

## Pruebas reproducibles

```powershell
node local-tests/plaid-core-tests.mjs
node local-tests/plaid-rest-tests.mjs
```

La segunda usa Node 24 para ejecutar el mismo handler TypeScript, reemplaza únicamente HTTP a Plaid por respuestas ficticias y utiliza Auth/PostgreSQL locales reales. Incluye ida y vuelta del cifrado. No necesita credenciales de Plaid. Node puede mostrar un aviso de detección de módulo al importar TypeScript; no afecta al resultado.

Para las pruebas contra el runtime Edge real, sirve primero la función con un archivo privado de pruebas que solo contenga `PLAID_ENV=sandbox` y `PLAID_LOCAL_ONLY=true`:

```powershell
node local-tests/node_modules/supabase/dist/supabase.js functions serve --workdir local-tests --env-file C:/ruta/absoluta/al/archivo/.env.plaid-test
$env:TEST_BROWSER = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
node local-tests/plaid-integration.cjs
```

Estas pruebas crean usuarios ficticios, no eliminan los datos locales y prueban Auth, PostgreSQL, Edge y Chromium. El flujo visual de Link utiliza un SDK simulado; el flujo REST usa fixtures. No se afirma haber completado Link ni llamadas reales a Sandbox con tus credenciales. Las pruebas existentes se ejecutan como indica el README y `node local-tests/integration.cjs` vuelve a ejecutar las 63 comprobaciones previas.

## Límites pendientes

- Falta la prueba interactiva con tus credenciales privadas de Sandbox. No se han probado bancos reales, OAuth bancario, webhooks, reconexión en update mode ni despliegues; están fuera del alcance local. La sincronización es manual.
- El balance actual y disponible son informativos y conservan su moneda; `available: null` se muestra como no disponible. Solo se permite registrar movimientos USD, porque el libro actual usa USD.
- La detección de duplicados manuales es conservadora: puede bloquear pagos legítimos de igual importe en fechas cercanas y no garantiza reconocer duplicados cuyos datos difieran. Deben revisarse manualmente. Tampoco se deduplican automáticamente instituciones reconectadas como nuevos Items.
- El almacenamiento usa un documento bancario por usuario para permitir confirmaciones atómicas en este entorno local. No está diseñado para grandes historiales ni sincronizaciones paralelas de alta carga. La revisión limita cada colección financiera a 5.000 movimientos.
- Si falla la persistencia tras intercambiar un token se intenta revocar el nuevo Item. Una interrupción del proceso o fallo de esa compensación puede requerir retirar el Item de prueba desde Plaid. Si desconectar en Plaid tiene éxito y falla la confirmación local, vuelve a consultar y desconectar; los tokens ya inválidos se tratan como revocados.
- La clave de cifrado no tiene rotación ni recuperación automatizadas. Las copias de seguridad locales pueden retener ciphertext histórico. No compartas bases de datos, archivos de entorno ni respaldos privados.

## Documentación oficial consultada

- [Plaid Link Web](https://plaid.com/docs/link/web/): carga directa del SDK oficial.
- [Plaid Transactions API](https://plaid.com/docs/api/products/transactions/) y [Sync](https://plaid.com/docs/transactions/sync-migration/): cursores, paginación y reconciliación.
- [Plaid Items](https://plaid.com/docs/api/items/): intercambio y revocación de tokens.
- [Supabase Edge Auth](https://supabase.com/docs/guides/functions/auth.md), [variables privadas](https://supabase.com/docs/guides/functions/secrets.md) y [changelog](https://supabase.com/changelog.md).

Consulta `PLAID-RESULTS.md` para los resultados reales y sus límites.
