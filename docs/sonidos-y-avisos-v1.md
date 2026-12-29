# Sonidos y avisos

- **Campana en la app** (`sonidos-v1.js`): operador y Administración (pedido nuevo; servicio sin asignar tarde o atrasado) y chofer (servicio asignado). Se consulta cada minuto, también con la pestaña atrás. Encendido y volumen por usuario y navegador. El navegador no deja sonar hasta el primer toque.
- **Teléfono con la app cerrada** (`avisos-push-v1.js`, `sw.js`): Web Push para el chofer. El tono lo pone el teléfono. En iPhone, sólo con AuxiliOS agregado a la pantalla de inicio.

## Encender los avisos al teléfono

1. Aplicar `migrations/20261229120000_avisos_push_chofer_v1.sql` (instala `pg_net`).
2. Generar las claves con `npx web-push generate-vapid-keys` y cargar los secretos `AVISOS_PUSH_PUBLICA`, `AVISOS_PUSH_PRIVADA` y `AVISOS_PUSH_SECRETO` (este último, al azar).
3. Desplegar `supabase/functions/avisos-push` sin `verify_jwt`: la función valida el secreto.
4. Guardar en Vault `avisos_push_url` (dirección de la función) y `avisos_push_secreto` (el mismo secreto).

Hasta el paso 3 la app no ofrece «Avisarme»; hasta el 4 la base no llama a nadie. Para apagarlo, borrar `avisos_push_url` de Vault. Si se cambian las claves, cada teléfono se vuelve a suscribir al abrir la app.
