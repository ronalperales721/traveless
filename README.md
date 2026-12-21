# Traveless

Acceso con Google Identity Services integrado en código. Para activarlo, seguir
[la configuración Google + Supabase Cloud](tasks/T02-google.md) y añadir
`GOOGLE_CLIENT_ID` a `.env.local`. Hasta entonces el botón permanece oculto;
el acceso por correo/contraseña continúa disponible. El usuario confirmó la
configuración y pruebas Google el 08/10; móvil/HTTPS siguen pendientes.

Prototipo de transporte lacustre con Next.js, TypeScript y Supabase Cloud. La [especificación](SPEC.md), el [plan](tasks/plan.md) y las [tareas](tasks/todo.md) usan exclusivamente Cloud como backend. T01–T03 implementadas con evidencias automáticas y Cloud; T03 tiene aceptación manual aprobada; los límites de T02 se registran en su evidencia. Reservas y pagos simulados verificados; integración de pasarela real pendiente.

## Prerrequisitos

- Node.js 24 LTS (24.11 o posterior dentro de la rama 24) y npm.
- Git.
- Un proyecto Supabase Cloud exclusivo de desarrollo. No se necesita Podman ni Docker para ejecutar esta web contra el servicio cloud.
- Graphify ya instalado para actualizar el mapa del proyecto; no es una dependencia de la aplicación.

## Arrancar la web

Desde la raíz del proyecto:

```powershell
npm ci
npm run dev
```

Abre [Traveless local](http://127.0.0.1:3000). La página inicial funciona sin Supabase ni variables de entorno porque todavía no accede a datos.

## Variables para Supabase Cloud

Cuando se disponga del proyecto cloud, preparar las variables sin sobrescribir una configuración existente:

```powershell
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Completar `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` con la URL y clave publicable del proyecto alojado en Supabase. El nombre `.env.local` es una convención de Next.js para un archivo privado de variables; no significa que Supabase se ejecute localmente.

La autenticación de T02 necesita una clave `sb_publishable_...`, no la clave service_role ni la contraseña de la base. La portada funciona sin configuración; `/acceso` se habilita al completar las variables. Reiniciar `npm run dev` después de editarlas. No guardar claves reales en Git.

Se conserva Supabase CLI junto con un `supabase/config.toml` mínimo. Las migraciones 202609260001 y 202609260002 ya se aplicaron por SQL Editor al proyecto Cloud configurado; no volver a ejecutarlas allí. La CLI todavía no está vinculada. No se usan comandos de arranque ni reset de bases locales.

## Preparar Auth en Cloud (T02)

1. En el Dashboard, comprobar que se trabaja en el proyecto **de desarrollo**. Ejecutar una vez [la migración de perfiles](supabase/migrations/202609260001_profiles.sql) en SQL Editor. Conservar el archivo como historial; no repetirla sobre un esquema ya migrado. Una futura adopción de `db push` requiere conciliar ese historial, no reaplicar SQL a ciegas.
2. Habilitar Email y mantener confirmación de correo. Traveless exige 12–128 caracteres de contraseña. Site URL del proyecto de desarrollo: `http://127.0.0.1:3000/acceso`.
3. Usar el enlace del correo predeterminado, confirmar y después iniciar sesión con correo y contraseña. El Dashboard exige SMTP propio para personalizar las plantillas; no hace falta añadirlo para la prueba actual. El formulario de código queda como alternativa si se configura una plantilla con `{{ .Token }}` de seis cifras. [Plantillas oficiales](https://supabase.com/docs/guides/auth/auth-email-templates).
4. Mantener los límites de intentos de Auth. Para cuentas de prueba, verificar la entrega de correo; si el servicio integrado restringe destinatarios, configurar SMTP de pruebas antes de registrar usuarios. No desactivar la confirmación para declarar la prueba aprobada.
5. Completar `.env.local`, arrancar la web y abrir `/acceso`. Crear dos turistas de prueba, confirmar sus correos e iniciar/cerrar sesión en navegadores separados.
6. Ejecutar [la prueba SQL de perfiles](supabase/tests/profiles.sql) en SQL Editor. Usa transacción y rollback; debe terminar sin excepciones. Registrar el resultado en [T02](tasks/T02-verification.md).

Las sesiones se guardan en cookies HttpOnly, SameSite=Lax y Secure en producción. Todas las llamadas a Auth pasan por servidor; no hay cliente Supabase en el navegador ni tokens en localStorage. La página privada verifica identidad con `getUser` y lee el perfil bajo RLS. Metadatos editables no asignan roles. [Guía SSR oficial](https://supabase.com/docs/guides/auth/server-side/creating-a-client).

## Roles y primer administrador (T03)

La migración [202609260002_roles.sql](supabase/migrations/202609260002_roles.sql) añade `set_profile_role`. Solo un administrador vigente puede ejecutarla con éxito. Nadie escribe directamente en perfiles; todos siguen leyendo solo el propio. La función valida el rol, serializa asignaciones y evita eliminar al último administrador. La revocación se consulta en la tabla, no en metadatos o roles antiguos de un JWT.

Para habilitar al primer administrador permanente, el responsable del proyecto ejecuta [bootstrap-admin.sql](supabase/bootstrap-admin.sql) en SQL Editor como postgres, sustituyendo el UUID vacío por la cuenta confirmada elegida. Rechaza cuentas sin confirmar y un segundo bootstrap. No existe endpoint público para ese paso. El procedimiento ya se probó con una cuenta ficticia y rollback; **no se concedió administración permanente a las dos cuentas de prueba**.

Una vez habilitado, `/cuenta` muestra el formulario de asignación por UUID. Turistas y operadores no ven ese formulario, pero la protección efectiva está en PostgreSQL y también deniega invocaciones RPC directas. Las pruebas están en [roles.sql](supabase/tests/roles.sql) y [bootstrap.sql](supabase/tests/bootstrap.sql); esta última se ejecuta antes del primer administrador permanente.

## Comprobaciones

```powershell
npm run lint
npm run typecheck
npm run build
npm test
```

`npm test` necesita una compilación previa: comprueba validación de entradas, portada, 404 y denegación de la cuenta cuando falta configuración; inicia y detiene su propio servidor. No sustituye las pruebas de Auth ni PostgreSQL Cloud. `npm run typecheck` genera los tipos de rutas antes de ejecutar TypeScript.

Prueba real Cloud: mantener credenciales del turista confirmado en `.env.test-b.local` (variables `TEST_EMAIL` y `TEST_PASSWORD`, excluidas de Git). Arrancar `npm start -- --port 3001` y, en otra terminal, ejecutar:

```powershell
node --env-file=.env.local --env-file=.env.test-b.local tests/cloud/auth.mjs
```

Estas pruebas contactan Cloud, inician y cierran sesiones, prueban contraseña/cookie inválida, verifican RLS y alteran deliberadamente los metadatos de rol de esas cuentas de prueba para demostrar que no conceden permisos. La opción `--signup` envía un correo de registro: usarla solo con un destinatario autorizado, una vez por cuenta. La prueba usa producción porque Next.js modifica Cache-Control en modo desarrollo.

ESLint está fijado en 9.39.5 por compatibilidad con los plugins React/import/accessibility de Next.js. npm advierte que esa rama terminó su soporte; ESLint 10 falla con los plugins instalados. Actualizar conjuntamente cuando admitan la versión 10, sin forzar peer dependencies ni desactivar reglas para ocultar el problema.

Para revisar manualmente la compilación: `npm start` y abre la misma dirección local. Para detener `dev` o `start`, usa Ctrl+C.

## Graphify y control de versiones

Para UI se incorporaron Impeccable y las skills de 21st.dev al [plan](tasks/plan.md).
El contexto del producto está en [PRODUCT.md](PRODUCT.md) y el de 21st en
`.21st/design.json`. Se prioriza al turista móvil y se construye directamente
en código. El [rediseño de portada, acceso y cuenta](tasks/UI-redesign.md) está
implementado con la dirección «Cuaderno de viaje». Los estilos se registran en
[DESIGN.md](DESIGN.md) y las comprobaciones y límites en la entrega UI.
`API_KEY_21ST` es una credencial de herramientas,
no de la web; configurarla de forma privada para habilitar consultas al catálogo.

```powershell
graphify query "Home RootLayout"
graphify update .
```

El grafo vive en `graphify-out/`; `.graphifyignore` excluye dependencias, herramientas locales, artefactos y credenciales. `.gitignore` también excluye el documento original `text.txt` porque contiene contenido privado ajeno al SRS. La especificación depurada y las tareas sí son versionables. El original permanece intacto en tu carpeta y no estará disponible en un clon del repositorio.

## Estado de verificación

La [evidencia de T01](tasks/T01-verification.md) registra el alcance corregido; [T02](tasks/T02-verification.md) y [T03](tasks/T03-verification.md) registran los resultados reales contra Cloud.

T04–T07 cerradas: SQL confirmado por el usuario y API de catálogo, embarcaciones y documentos privados comprobadas contra Cloud. [T07](tasks/T07-verification.md) incluye subida/descarga reales, aislamiento y revisión administrativa aprobados el 06/10. [T08](tasks/T08-verification.md) cerrada con SQL y dos pruebas API Cloud aprobadas. [T09](tasks/T09-verification.md) cerrada con SQL y carrera Cloud confirmados. [T10](tasks/T10-verification.md) cerrada con vencimiento/disponibilidad comprobados. [T11](tasks/T11-verification.md) cerrada: SQL y API concurrente Cloud confirmados por el usuario el 10/10/2026, con pagos y tickets ficticios. No hay despliegue en Vercel.

La cuenta de `.env.test.local` ahora es administradora. No usarla en `tests/cloud/auth.mjs`, que exige turista. El alias de `.env.test-b.local` conserva ese rol.

## T12 verificado

[Manifiesto y embarque online](tasks/T12-verification.md): migración, RPC privadas,
endpoints y pruebas disponibles; SQL aprobado tras corregir ambigüedad y API Cloud
aprobada según resultados del usuario el 10/10/2026. T12 cerrada.

## T13 verificado

[Cuaderno de embarque offline](tasks/T13-verification.md) en `/embarque.html`,
accesible desde la cuenta del operador. Cola IndexedDB, pantalla disponible sin red,
entrada manual y lectura QR cuando el navegador admite BarcodeDetector.
Build, lint y 16 pruebas locales aprobadas; navegador con servidor ficticio probado.
El usuario confirmó las tres casillas de aceptación de T13 el 11/10/2026.
Se mantiene un dispositivo por salida y la evidencia separada de T02-G.

## T14 verificado

[Completar salida y reseñar](tasks/T14-verification.md): migración y API con
permisos, finalización después del horario y una reseña por reserva confirmada
y embarcada. Ambos PASS SQL y API Cloud confirmados por el usuario el 11/10/2026.

## T15 verificado

[Recorrido del turista](tasks/T15-verification.md): `/viajes` y `/mis-viajes`,
contenido español/inglés, reserva, simulación, QR y reseña. Build, lint y 22 pruebas
locales aprobados. Migración, SQL/API Cloud y recorrido manual confirmados por el usuario; T15 cerrada.

## Stripe en pruebas

[Configuración y verificación](tasks/STRIPE-verification.md). Checkout con tarjetas
de prueba, webhook verificado y compensación por vencimiento. Desactivado por defecto
y prohibido en producción. Yape/Plin pendientes. SQL/checkout API Cloud y pago test con webhook HTTP 200/QR confirmados.
Reenvío pagado, reembolso tardío y revisión móvil siguen pendientes.

## T16 en curso

[Guía de reproducción y reporte consolidado](tasks/T16-verification.md).
Instalación Cloud limpia, medición 3G y despliegue HTTPS todavía sin acreditar.
