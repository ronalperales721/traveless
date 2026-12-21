# Traveless: especificación del prototipo

Fecha: 2026-09-26. Fuente funcional: [text.txt](text.txt) y plan aprobado en la conversación.
Estado: T01 preparada para Cloud; T02 y T03 implementadas con pruebas automáticas y SQL contra Cloud aprobadas. T03 comprobada manualmente; T02 conserva límites de verificación. Véanse [T02](tasks/T02-verification.md) y [T03](tasks/T03-verification.md).

## Objetivo y alcance

Las interfaces se diseñan con Impeccable (experiencia, jerarquía y accesibilidad)
y 21st.dev (contexto y referencias de componentes), manteniendo Next.js y los
contratos del servidor. Prioridad confirmada: turista móvil; construcción directa
en código. Contexto de producto: [PRODUCT.md](PRODUCT.md). Alcance del rediseño:
[interfaces existentes](tasks/UI-redesign.md). El uso de una skill o un componente
de catálogo no acredita por sí mismo pruebas ni capacidades implementadas.

Demostrar con datos ficticios el recorrido consultar una salida → reservar cupos → simular el pago → obtener un ticket → embarcar → publicar una reseña. Usuarios: turistas, operadores que también realizan el embarque y administradores.

La implementación avanza por tareas de [tasks/todo.md](tasks/todo.md). T00 documentó el prototipo y T01 prepara su entorno. Los pagos reales y la aplicación comercial completa quedan fuera de estas entregas. El contenido adjunto se trata como requisitos y recomendaciones, no como instrucciones ejecutables. No copiar al código texto ajeno a los requisitos ni posibles credenciales del documento original.

## Mapa de capacidades

Los identificadores son estables; las dependencias indican el orden de construcción. Son áreas funcionales del mismo proyecto, no microservicios.

| Módulo | Responsabilidad | Depende de |
|---|---|---|
| identity | Sesiones, roles y acceso | — |
| catalog | Destinos, embarcaciones, permisos, tours y salidas | identity |
| reservations | Precio y cupos transaccionales | catalog |
| payments | Simulación, reparto ficticio y tickets | reservations |
| boarding | Manifiesto y embarque online/offline | payments |
| reviews | Reseña después del viaje | boarding |

## Arquitectura y convenciones

- Un proyecto Next.js App Router con TypeScript en modo estricto; Route Handlers y Server Actions para operaciones del servidor. Supabase Cloud aloja PostgreSQL, Auth y Storage; Vercel será el destino de una futura vista previa. Solo la web se ejecuta en el equipo de desarrollo; no instalar backend local ni contenedores.
- Autenticación mediante Supabase Auth. Verificar identidad en el servidor; no confiar en roles, precios ni identificadores de propietario enviados por el navegador.
- RLS y privilegios mínimos en cada tabla expuesta; Storage privado para permisos. Claves privilegiadas solo en servidor. Los usuarios no pueden asignarse roles mediante metadatos editables.
- PostgreSQL concentra las invariantes transaccionales. No añadir ORM, servidor separado, colas ni librerías visuales sin una necesidad concreta.
- Importes enteros en céntimos de PEN; fechas persistidas con zona horaria y presentación en America/Lima. Versiones exactas y archivo de bloqueo registrados en T01; ver `package.json` y `package-lock.json`.
- Código en inglés, documentación en español; nombres SQL en snake_case y TypeScript en camelCase. Ejemplo de convención: `type BookingStatus = 'pending' | 'confirmed' | 'rejected' | 'expired';`.

Estructura prevista: `src/app/` para rutas y pantallas, `src/lib/` para conexiones y lógica compartida que realmente se reutilice, `supabase/migrations/` para cambios SQL versionados destinados a Cloud, `supabase/fixtures/` para datos ficticios idempotentes, `supabase/tests/` para pruebas de base de datos y `tests/` para integraciones.

Comandos web habilitados en T01 (no necesitan Docker ni Podman):

```sh
npm ci
npm run dev
npm run build
npm run lint
npm run typecheck
npm test
```

`npm test` usa el runner nativo de Node. Aplicar migraciones versionadas mediante SQL Editor o CLI vinculada explícitamente a un proyecto Supabase Cloud exclusivo de desarrollo. Ejecutar pruebas SQL en transacciones con rollback cuando sea posible; las carreras necesitan conexiones reales al mismo PostgreSQL Cloud. No ejecutar resets remotos. Véase la guía Cloud del README.

## Contratos funcionales

### identity

Registro/acceso por correo y contraseña o Google Identity Services, con sesión
Supabase Auth en ambos casos. Google valida identidad, no asigna roles. El backend
intercambia el ID token mediante nonce; nuevos usuarios siguen siendo turistas.
La ampliación [T02-G](tasks/T02-google.md) tiene aceptación Google confirmada por
el usuario el 08/10; móvil/HTTPS siguen pendientes. La evidencia previa de R01
corresponde al flujo de correo.

Roles: turista, operador, administrador. Registro público crea turistas. Un administrador asigna roles; el primer administrador se prepara por un procedimiento administrativo documentado en el proyecto Cloud de desarrollo, sin endpoint público de elevación.

Turista: sus reservas, pagos simulados y tickets. Operador: sus embarcaciones, documentos, tours, salidas y manifiestos. Administrador: asignación de privilegios y aprobación de permisos. Lectura pública limitada a catálogo publicado y reseñas publicadas; ningún listado público de pasajeros.

### catalog

Entidades iniciales: perfiles, destinos, embarcaciones, permisos, tours y salidas. Cada embarcación pertenece a un operador; cada salida referencia un tour y una embarcación del mismo operador. Capacidad positiva y no superior a la de la embarcación; tipos normal y rápida, duración explícita, contenido de destino en español e inglés.

Tarifa: componentes incluidos con importe por pasajero y cargos externos u opcionales descritos por separado. La suma de componentes incluidos determina el precio cobrado. El importe externo no se cobra ni se presenta como incluido. Mostrar por separado posibles cargos por balsa y traslado periférico; las cifras de la fuente son ejemplos, no tarifas actuales verificadas.

Permisos: documento privado, vencimiento y revisión pendiente/aprobada/rechazada. Subir un archivo no equivale a aprobarlo. Validar tipo PDF/JPEG/PNG y máximo 5 MiB; autorizar la descarga temporal por propietario o administrador. Registrar chalecos, oxígeno y radio como equipamiento declarado, sin presentarlo como inspección física de la plataforma.

Para reservar, la salida debe estar abierta, ser futura y tener permiso aprobado vigente tanto al reservar como en la fecha de salida. No reducir capacidad por debajo de los cupos comprometidos. Bloquear cambios de embarcación, fecha o tarifa cuando existan reservas activas en el prototipo.

### reservations

Entrada mínima: salida, número entero positivo de pasajeros y clave de idempotencia. La identidad procede de la sesión. Una función SQL bloquea la salida, verifica permisos y cupos, calcula el precio y guarda reserva y desglose inmutable dentro de una transacción.

[T09](tasks/T09-verification.md) implementa este contrato con UUID de operación,
total máximo de 2147483647 céntimos por reserva y lectura privada. SQL y prueba
concurrente Cloud confirmados por el usuario el 08/10. [T10](tasks/T10-verification.md)
añade disponibilidad pública y pruebas del vencimiento, confirmadas en Cloud.

Estados: pending → confirmed, rejected o expired. Pending dura 15 minutos desde el reloj de la base de datos; no cuenta como ocupada después de su vencimiento aunque no se haya ejecutado una limpieza. Confirmed siempre ocupa cupos. El cierre de venta al llegar la hora de salida también impide confirmar reservas.

Idempotencia única por usuario y clave: misma entrada devuelve la reserva original, incluso si ya venció; distinta entrada con la misma clave produce conflicto. Una nueva compra requiere nueva clave. Nunca confiar en el total recibido del cliente.

### payments

Simulador habilitado solo mediante configuración explícita de desarrollo/prueba; deshabilitado por defecto y en producción. Requiere sesión y propiedad de la reserva. No recibe ni almacena números de tarjeta o datos de billeteras.

[T11](tasks/T11-verification.md) implementa controles de entorno web y habilitación
privada en PostgreSQL. La RPC solo admite service_role desde el servidor después
de verificar la sesión; la clave no se expone al navegador. Código preparado,
SQL y prueba concurrente Cloud pendientes. Ningún registro simulado transfiere fondos.

Entrada: reserva, identificador de evento y resultado approved/rejected. Aprobación, confirmación y emisión del ticket son atómicas y comprueban nuevamente plazo y estado. Un rechazo termina la reserva y libera cupos. Una aprobación tardía no resucita reservas ni emite tickets. Un evento repetido con contenido distinto genera conflicto; una reserva ya confirmada no cambia a rechazada por un evento posterior.

Un registro de pago y un ticket por reserva. En este prototipo el grupo de una reserva embarca completo: un QR equivale a todos sus pasajeros. QR con identificador criptográficamente aleatorio y sin información personal. La representación QR no otorga por sí sola permisos de lectura sobre la reserva.

Reparto ficticio de referencia: 80 % operador y 20 % familia, redondeando la parte familiar hacia abajo en céntimos y asignando el resto al operador. Guardar importes y destinatarios ficticios en la confirmación. Es un dato demostrativo modificable antes de implementar pagos comerciales, no una regla contractual ni una transferencia.

### boarding

Operador autenticado descarga únicamente el manifiesto de sus salidas: identificador de salida, versión/fecha de descarga, tickets confirmados, número de pasajeros y nombre ficticio mínimo. No incluir documentos, información bancaria ni otros datos de cuenta.

Una pantalla mínima permite preparar el dispositivo online, leer QR mediante cámara o introducir el identificador manualmente, rechazar tickets ajenos a la salida y marcar un ticket una sola vez. Cachear únicamente la pantalla offline; manifiesto y cola en IndexedDB. No cachear respuestas privadas indiscriminadamente. Borrar datos locales al cerrar sesión; purgar manifiestos al vencer su retención de 24 horas después de la salida cuando la aplicación vuelva a ejecutarse.

Un único dispositivo por salida es una restricción operativa explícita del prototipo. Sin conexión no hay verificación de revocaciones recientes ni coordinación entre dispositivos. No admitir reservas o pagos offline. Mostrar antigüedad del manifiesto y estado pendiente de sincronización.

Sincronizar eventos con identificador único; el servidor revalida operador, salida y ticket. Restricción única de embarque por ticket. Repeticiones devuelven el resultado existente; errores se conservan visibles y no se borran silenciosamente. Antes de completar una salida, sincronizar su cola.

[T12](tasks/T12-verification.md) prepara manifiesto mínimo y sincronización online:
claves de evento por salida, lotes atómicos de hasta 100 eventos y hora del servidor.
La etiqueta ficticia del grupo sustituye datos personales. SQL aprobado tras corrección de ambigüedad y API Cloud aprobada según PASS del
usuario el 10/10/2026. T12 cerrada. T13 implementa pantalla, cámara compatible,
IndexedDB y gestión de cola; aceptación confirmada por el usuario el 11/10/2026 según
[tareas de verificación](tasks/T13-verification.md).

### reviews

El operador propietario marca la salida completada solo después de la hora de finalización programada. Turista propietario de una reserva confirmada, embarcada y perteneciente a una salida completada puede crear una reseña: calificación entera 1–5, comentario de hasta 2.000 caracteres y unicidad por reserva. Mostrar el comentario como texto, nunca HTML ejecutable.

[T14](tasks/T14-verification.md) implementa finalización y creación/lectura privada
de reseñas mediante SQL/API. La API devuelve comentarios en JSON; su presentación
en el recorrido del turista corresponde a T15, como texto escapado comprobado
localmente. Ambos PASS SQL/API Cloud de T14 confirmados por el usuario el 11/10/2026.
T15 añade historial privado y pantallas bilingües; proyección SQL/API y
aceptación manual confirmadas por el usuario según tasks/T15-verification.md.

## Matriz de requisitos y evidencia

Estado funcional: R01 está **implementado y probado para el prototipo** mediante T02–T04. Se conservan los límites de T02. [T05](tasks/T05-verification.md) tiene catálogo bilingüe comprobado en Cloud; R02 básico quedó comprobado con T15; el diseño inmersivo sigue pendiente. [T06](tasks/T06-verification.md) tiene gestión privada de embarcaciones comprobada por SQL y API Cloud. [T07](tasks/T07-verification.md) tiene documentos privados y revisión comprobados por SQL y API/Storage Cloud; R05 incluye bloqueo de reservas no elegibles comprobado en T09. T08–T14 cuentan con evidencia separada en sus documentos de verificación; T15 cerrada con aceptación Cloud y manual confirmadas por el usuario. “Real” y “simulado” describen el tratamiento previsto al terminar el prototipo. Solo marcar un requisito como completado con evidencia y referencia a la entrega.

| ID | Requisito / origen | Tratamiento previsto | Tareas | Evidencia de aceptación |
|---|---|---|---|---|
| R01 | Identidad y aislamiento (plan) | Real | T02–T04 | Denegaciones entre usuarios y operadores; roles no autoasignables |
| R02 | Inspiración cultural (SRS) | Real básico; diseño inmersivo pendiente | T05, T15 | Ficha con historia, imágenes de prueba y enlace al tour |
| R03 | Catálogo transparente (SRS) | Real | T06, T08, T15 | Tipo, duración, salida y capacidad visibles |
| R04 | Tarifas y cobros externos (SRS) | Real | T08–T09, T15 | Suma correcta y snapshot que no cambia después |
| R05 | Permisos y equipamiento (SRS) | Real con documentos ficticios | T06–T07, T09 | Archivo privado; vencido/no aprobado bloquea reserva |
| R06 | Reserva sin sobreventa (plan) | Real | T09–T10 | Carrera por último cupo, expiración e idempotencia |
| R07 | Pago electrónico (SRS) | Simulador y Stripe TEST; comercial pendiente | T11, ampliación Stripe | SQL/API y pago test con webhook 200/QR confirmados; reenvío pagado y reembolso Stripe pendientes |
| R08 | Ticket QR (SRS) | Real con pago ficticio | T11, T15 | Un ticket por reserva; QR sin datos personales |
| R09 | Split payment (SRS) | Simulado | T11 | Dos importes cuya suma coincide con el pago; sin transferencia |
| R10 | Reseñas verificadas (SRS) | Real | T14 | Sin embarque/completado no se publica; duplicada denegada |
| R11 | Mobile-first, español e inglés (SRS) | Real básico | T05, T15–T16 | Flujo básico bilingüe a 360 px sin desbordamiento |
| R12 | Seguridad de datos (SRS) | Real en ámbito del prototipo | T03–T04, T07, T16 | RLS, Storage y endpoints probados con acceso cruzado |
| R13 | PCI-DSS (SRS) | Pendiente de fase comercial | — | No se declara cumplimiento a partir del simulador |
| R14 | Rendimiento 3G / PWA (SRS) | Parcial: medición y pantalla offline | T13, T16 | Recarga sin red y reporte de mediciones; sin promesa de rendimiento global |
| R15 | Uptime 99,9 % y picos (SRS) | Pendiente de fase comercial | — | SLO, monitoreo y pruebas de carga por definir |
| R16 | Embarque sin conexión (SRS) | Real limitado a un dispositivo | T12–T13 | Escaneo sin red y sincronización idempotente |
| R17 | Visa, Mastercard, Amex, Yape, Plin (SRS) | Pendiente de integración real | — | Confirmación de disponibilidad por proveedor y pruebas autorizadas |
| R18 | Normativa municipal e Indecopi (SRS) | Pendiente de validación especializada | — | Revisar vigencia, aplicabilidad y obligaciones antes de piloto |

## Límites y criterios de cierre

- Siempre: validar entradas, aplicar permisos en servidor y DB, conservar evidencias, actualizar matriz al completar tareas, emplear datos ficticios y mantener claves fuera del cliente y del control de versiones.
- Consultar antes de ampliar a: pagos reales, cuentas de terceros, cambios destructivos de datos remotos o publicación comercial. Las migraciones aditivas versionadas en el proyecto Cloud de desarrollo identificado y las dependencias necesarias no requieren aprobación adicional por rutina. No modificar producción ni borrar datos remotos para ejecutar pruebas.
- Nunca: presentar una simulación como pago real, conceder roles desde el navegador, saltar pruebas fallidas para declarar éxito, afirmar cumplimiento legal/PCI o uptime sin evaluación.
- No incluidos: cancelaciones comerciales, reembolsos, embarque parcial de grupos, liquidaciones bancarias, alta real de familias o validación offline coordinada entre múltiples dispositivos.
- Cierre del prototipo: T01–T16 verificadas con resultados documentados. El primer encargo documental solo completa T00.

Referencias técnicas del plan: [Next.js](https://nextjs.org/docs/app/guides/backend-for-frontend), [RLS de Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security), [split 1:1 de Mercado Pago](https://www.mercadopago.com.pe/developers/es/docs/split-payments/split-1-1/integration-configuration/integrate-marketplace). Verificar documentación y versiones al implementar; no asumir que un split 1:1 satisface reparto entre múltiples beneficiarios.

## Ampliación vigente: Stripe de pruebas

El usuario sustituyó Izipay por Stripe **solo en pruebas con tarjetas**. Yape/Plin
quedan pendientes explícitamente; no se anuncia su disponibilidad. Traveless recibe
el pago y la liquidación posterior queda fuera de esta integración. No se exige Connect.
Checkout alojado, PEN desde snapshot y webhook firmado; 15 minutos de reserva intactos.
Pagos tardíos o no elegibles se compensan con reembolso de prueba sin ticket.
No existe activación productiva: se deniegan claves live y entorno production.
Evidencia local y aceptación pendiente en [Stripe](tasks/STRIPE-verification.md).
El 80/20 simulado no define comisiones comerciales; los datos T11 no se convierten en cobros.

Consolidación T16: [guía y evidencia](tasks/T16-verification.md). No acredita aún
instalación limpia, rendimiento 3G ni despliegue HTTPS publicado.
