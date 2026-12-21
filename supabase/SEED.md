# T04 — Actores reproducibles en Supabase Cloud

Usar exclusivamente un proyecto Cloud de desarrollo con las migraciones T02/T03
aplicadas y el administrador ya confirmado. No requiere backend local ni reset.

La carga crea cuatro cuentas ficticias: `traveless-tourist-a`, `traveless-tourist-b`,
`traveless-operator-a` y `traveless-operator-b`, todas en `example.invalid`.
El quinto actor es el administrador existente de `.env.test.local`.
Las dos cuentas reales previas permanecen; se esperan cinco actores del conjunto,
no cinco usuarios totales en el proyecto.

## Ejecutar

1. En `.env.seed.local` (ignorado por Git), completar `SUPABASE_SECRET_KEY` con
   la clave secreta del proyecto y `TRAVELESS_SEED_PROJECT_REF` con su referencia.
   La URL de `.env.local` debe corresponder exactamente a esa referencia.
2. Mantener `TEST_EMAIL` y `TEST_PASSWORD` del administrador en `.env.test.local`.
3. Ejecutar desde la raíz, dos veces para comprobar repetibilidad:

```powershell
node --env-file=.env.local --env-file=.env.seed.local scripts/seed-actors.mjs
node --env-file=.env.local --env-file=.env.seed.local scripts/seed-actors.mjs
node --env-file=.env.local tests/cloud/actors.mjs
```

La clave administrativa se usa solo por esta CLI para listar/crear usuarios;
nunca debe tener prefijo `NEXT_PUBLIC_` ni desplegarse en Vercel. Las asignaciones
usan la RPC existente con la sesión del administrador. Las pruebas de sesiones
usan exclusivamente la clave pública y contraseñas de los actores, sujetas a RLS.

## Repetibilidad y límites

Las contraseñas aleatorias se guardan antes de crear cuentas en
`.env.seed-actors.json`, excluido de Git. Conservar este archivo privado para
repetir la carga; no compartirlo ni copiarlo a otro proyecto. Windows conserva
los permisos heredados del directorio: usar una cuenta de sistema privada.
Un fallo parcial permite repetir la misma operación con esas credenciales.
La carga no cambia contraseñas ni elimina cuentas. Una colisión de correo sin
la marca administrativa `traveless_fixture=traveless-t04-v1` detiene el proceso.
También comprueba que las credenciales guardadas permiten iniciar sesión antes
de asignar roles. Si se perdió el archivo privado, restaurar su copia original;
la carga no restablece contraseñas ni adopta sesiones con otra identidad.
Repetir restaura los roles previstos de las cuatro fixtures, por lo que debe
ejecutarse fuera de otras pruebas que modifiquen temporalmente sus roles.

Se emplea la [API oficial de creación administrativa](https://supabase.com/docs/reference/javascript/auth-admin-createuser)
con confirmación explícita de cuentas sintéticas, sin enviar correos. Esto no
desactiva la confirmación de registros normales ni prueba entrega de correo.
La [lista paginada de usuarios](https://supabase.com/docs/reference/javascript/auth-admin-listusers)
permite reutilizar los UUID existentes. No se escriben filas de Auth mediante SQL.

El test comprueba cinco inicios de sesión, lectura propia, las 20 combinaciones
de lectura cruzada, denegación de escrituras directas, permisos de RPC y logout.
Las pruebas SQL `tests/profiles.sql` y `tests/roles.sql` pueden ejecutarse además
en SQL Editor; revierten sus fixtures. No repetir `tests/bootstrap.sql` después
de establecer un administrador permanente.

Las cuentas se conservan para T05 y siguientes. Para retirarlas, el responsable
puede revisar los cuatro correos y su marca en Auth antes de eliminarlas desde
el Dashboard; no borrar el administrador ni hacer reset de la base.

## Fixtures de tours y salidas (T08)

Después de aplicar la migración T08, `tests/cloud/departures.mjs` carga y verifica
datos ficticios mediante las API con las sesiones T04. Reutiliza tours y salidas
futuras en ejecuciones consecutivas; requiere embarcaciones T06 y permiso aprobado
T07. Ver [instrucciones T08](../tasks/T08-verification.md). Sin reset remoto.
