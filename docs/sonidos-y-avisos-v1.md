# Sonidos y avisos

- **Campana en la app** (`sonidos-v1.js`): operador y Administración (pedido nuevo; servicio sin asignar tarde o atrasado) y chofer (servicio asignado). Se consulta cada minuto, también con la pestaña atrás. Encendido y volumen por usuario y navegador. El navegador no deja sonar hasta el primer toque.
- **Teléfono con la app cerrada** (`avisos-push-v1.js`, `sw.js`): Web Push para el chofer. El tono lo pone el teléfono. En iPhone, sólo con AuxiliOS agregado a la pantalla de inicio. Es obligatorio: al entrar, un modal que no se cierra le pide al chofer que lo active. Deja pasar sólo si el teléfono no puede recibir avisos o si falla la red.

## Encender los avisos al teléfono

1. Aplicar `migrations/20261229120000_avisos_push_chofer_v1.sql` (instala `pg_net` y crea el secreto compartido en Vault).
2. Desplegar `supabase/functions/avisos-push` sin `verify_jwt`: la función valida el secreto. Genera sus claves la primera vez y las guarda en Vault.
3. Guardar en Vault `avisos_push_url` con la dirección de la función.

Hasta el paso 2 la app no pide activar los avisos; hasta el 3 la base no llama a nadie. Para apagarlo, borrar `avisos_push_url` de Vault.
