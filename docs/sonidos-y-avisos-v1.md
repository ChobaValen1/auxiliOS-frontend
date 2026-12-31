# Sonidos y avisos

- **Campana en la app** (`sonidos-v1.js`): operador y Administración (pedido nuevo; servicio sin asignar tarde o atrasado) y chofer (servicio asignado). Se consulta cada minuto, también con la pestaña atrás. Encendido y volumen por usuario y navegador, al pie del panel de Alertas. El navegador no deja sonar hasta el primer toque.
- **Teléfono con la app cerrada** (`avisos-push-v1.js`, `sw.js`): Web Push para el chofer. El tono lo pone el teléfono. En iPhone, sólo con AuxiliOS agregado a la pantalla de inicio. Es obligatorio: al entrar, un modal que no se cierra le pide al chofer que lo active. Deja pasar sólo si el teléfono no puede recibir avisos o si falla la red.
- **Computadora del operador con AuxiliOS cerrado** (los mismos archivos): servicio sin asignar (10 minutos después de cargado o de su hora), servicio atrasado y pedido nuevo de un portal. `pg_cron` corre `app_private.push_operator_alerts_v1()` una vez por minuto y junta lo del mismo minuto en un aviso; lo ya avisado queda en `app_private.push_operator_notices`. Chrome tiene que estar abierto y el sonido es el de Windows. Es opcional: modal con «Ahora no» para el rol operador, y botón al pie del panel de Alertas (la campanita) para operador y Administración. Con AuxiliOS abierto, `sw.js` le pregunta a la pestaña si ya avisa ella: el cartel va mudo o no va.

## Encender los avisos al operador

En este orden, con los del chofer ya encendidos: aplicar `migrations/20261229200000_avisos_push_operador_v1.sql`, desplegar `avisos-push` y publicar la app. Hasta que un operador lo active no se llama a nadie. Para apagar sólo esto: `select cron.unschedule('avisos-push-operador');`.

## Encender los avisos al teléfono

1. Aplicar `migrations/20261229120000_avisos_push_chofer_v1.sql` (instala `pg_net` y crea el secreto compartido en Vault).
2. Desplegar `supabase/functions/avisos-push` sin `verify_jwt`: la función valida el secreto. Genera sus claves la primera vez y las guarda en Vault.
3. Guardar en Vault `avisos_push_url` con la dirección de la función.

Hasta el paso 2 la app no pide activar los avisos; hasta el 3 la base no llama a nadie. Para apagarlo, borrar `avisos_push_url` de Vault.
