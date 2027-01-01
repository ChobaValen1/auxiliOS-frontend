// AuxiliOS · Cómo resolver los errores más comunes, vistos desde la oficina. Sale de la Guía de operación; se suma a fichas.mjs.
// Un chofer con un problema tiene sus propias fichas (ch-…): acá está lo que hace quien lo atiende.
const OFICINA = ["operador", "administracion"], ADMIN = ["administracion"];
const f = (id, roles, titulo, claves, texto) => ({ id, roles, titulo, claves, texto });

export const GUIA = [
  f("g-remito-chofer", OFICINA, "Un chofer no puede empezar, firmar o enviar el remito", "chofer error mensaje remito no deja completar confirmaciones google maps formato cobro ayudar",
    `Pedile una captura del mensaje.
- «Iniciá la jornada con el móvil asignado»: que inicie la jornada, o reasigná el servicio al camión que está usando.
- «Tenés el servicio sin terminar» o «Tenés el remito sin terminar»: que termine primero ese. Si llegó y no se hizo, que lo marque como activado.
- «Primero empezá el servicio…»: van en orden, que empiece por el que indica.
- «Ya tenés un servicio activo»: que use el que tiene asignado.
- «Este remito fue anulado»: que actualice Servicios y lo haga de nuevo.
- «Seleccioná origen y destino desde Google Maps»: que toque una de las sugerencias.
- «Operaciones debe definir el formato de cobro de peajes»: editá el servicio, elegí el formato y guardá.
- «Faltan confirmaciones»: que las marque todas y firme en el recuadro.
- «No se pudo enviar el remito»: que no cierre la pantalla y reintente con mejor señal.`),
  f("g-jornada-chofer", ["operador"], "Un chofer no puede iniciar o cerrar la jornada", "chofer dice no deja arrancar empezar abrir jornada km menor ultimo registrado ya tiene jornada abierta camion error mensaje ayudar",
    `Pedile una captura del mensaje. Lo que resuelve el chofer:
- «Ya tenés una jornada activa en curso»: que la cierre desde Km y después inicie la nueva.
- Pide un motivo por la Grilla: no está bloqueado. Que lo escriba y toque Abrir jornada igual.
- Pide foto u horas de motor: la foto del tablero es obligatoria, y las horas se piden en los móviles 120 y 122.
- «El KM ingresado es menor al último registrado»: que revise el número completo del tablero. Si está bien, el error está en un registro anterior y lo corrige Administración con la foto del tablero.
Lo que resuelve Administración:
- «Este camión ya tiene una jornada abierta»: otro chofer no la cerró. Mientras tanto puede salir con otro camión libre.
- «Ya registraste tu jornada con el camión»: hay que reabrirla.
Que no ponga un kilometraje inventado para poder salir.`),
  f("g-sin-precio-op", ["operador"], "Dice que el servicio o la prestadora no tiene precio configurado", "aparece mensaje error no deja crear guardar servicio tarifa falta precio prestadora habilitado",
    `Ese tipo de servicio está habilitado para la prestadora, pero no tiene un precio cargado para la fecha.
1. Revisá que la prestadora, el tipo de servicio y la fecha sean los correctos.
2. Si están bien, pedile a Administración que cargue el precio. Pasale la prestadora, el tipo de servicio y la fecha.
3. Cuando te avisen, volvé a abrir el formulario y cargalo.
Ojo: no elijas otro tipo de servicio ni lo cargues como particular para que te deje seguir. Se facturaría mal.`),
  f("g-sin-precio-ad", ADMIN, "Dice que el servicio o la prestadora no tiene precio configurado", "aparece mensaje error no deja crear guardar servicio tarifa falta precio prestadora habilitado operador",
    `El tipo de servicio está habilitado para la prestadora, pero no tiene un precio general cargado para la fecha del servicio.
1. En Configuración › Prestadoras y tarifas › Tarifas, elegí la prestadora.
2. Buscá el servicio que dice Sin precio cargado y tocá Cargar precio.
3. Mirá la fecha de «Vigente desde»: no acepta fechas pasadas.
4. Volvé a abrir el formulario del servicio.
Si la prestadora no hace ese servicio, sacalo de sus Servicios habilitados.`),
  f("g-camara-chofer", OFICINA, "A un chofer le falla la cámara o pierde la foto", "camara permiso foto tablero ticket se reinicia lee mal numero ayudar chofer",
    `- Sin permiso: que habilite la cámara en los ajustes del navegador, o elija la foto de la galería.
- La app se reinicia al sacar la foto: que vuelva a entrar. Suele recuperar la foto y los datos; si falta la foto, que la saque de nuevo.
- La app lee mal el número: que lo corrija a mano antes de guardar. En los km manda el tablero.`),
  f("g-senal-chofer", OFICINA, "A un chofer le dice «Pendiente de sincronizar» o no tiene señal", "offline internet no llego jornada remito carga no aparece oficina sincronizar",
    `Está guardado en su teléfono y todavía no llegó a la oficina. La jornada, el remito y la carga de combustible se envían cuando vuelve la señal.
1. Que abra la app con buena señal y espere.
2. Hasta que se envíe, que no lo cargue de nuevo, no cierre sesión, no borre los datos del navegador ni desinstale la app.`),
  f("g-avisos-chofer", OFICINA, "A un chofer no le llegan los avisos", "notificaciones sonido telefono iphone no suena chofer aviso servicio",
    `1. Que toque el engranaje, entre a Notificaciones y los active.
2. En iPhone sólo funcionan si agregó AuxiliOS a la pantalla de inicio.
Aunque no suene, los servicios le aparecen igual en la app.`),
  f("g-que-mandar", OFICINA, "Qué datos mandar para que resuelvan un problema", "avisar error falla consultar soporte captura urgente escalar que informacion pedir",
    `- Una captura de la pantalla completa, con el mensaje.
- El número de servicio, o el chofer, el camión y la fecha de la jornada.
- Qué estabas haciendo, a qué hora y qué probaste.
Avisá en el momento si nadie puede entrar, si un chofer no puede salir a trabajar, si faltan datos sin explicación o si hay importes mal en muchos servicios. Lo demás anotalo y seguí.
Ante la duda, no anules ni reabras: sacá una captura y consultá.`),
  f("g-rutina", ADMIN, "Qué revisar todos los días", "rutina diaria manana tarde control tareas dia empezar cubrir reemplazo vacaciones pendientes",
    `A la mañana:
1. En Personal › Jornadas, mirá las abiertas. Si quedó una del día anterior, preguntale al chofer si terminó. Muchas siguen de noche y no es un error.
2. En Servicios › Servicios, resolvé los Servicios creados por el chofer, los que están sin asignar y los atrasados.
3. Abrí la campana: lo urgente está arriba.
A la tarde:
1. En Camiones › Combustible, revisá la pestaña Para revisar.
2. Fijate que los servicios terminados hayan quedado finalizados.
Al empezar la semana, mirá que la Grilla tenga cargados los próximos días.`),
  f("g-corregir-reglas", ADMIN, "Qué cuidar antes de corregir algo", "reglas cuidado no tocar que no hacer anular consultar motivo correccion seguro",
    `1. Hablá primero con el chofer.
2. Corregí contra la foto del tablero, del ticket o del remito, no de memoria.
3. Escribí un motivo que se entienda: queda registrado con tu nombre y la hora.
4. Si el sistema no te deja, leé el mensaje: casi siempre dice qué falta.
No cambies sin consultar: tarifas, prestadoras, facturas ya hechas, sueldos aprobados o pagados y datos de meses anteriores.`),
  f("g-combustible-chofer", ADMIN, "Un chofer no puede guardar la carga de combustible", "error mensaje km tablero jornada fecha ticket no lee foto ayudar cargar nafta gasoil",
    `- «Pusiste… km. En la jornada del… el tablero…»: que ponga el número completo del tablero, no el del ticket, y revise la fecha. Si el km de la jornada está mal, corregilo con Editar jornada.
- «La fecha no puede ser posterior a hoy»: va la fecha impresa en el ticket.
- «Todavía no tenés jornadas para asociar la carga»: primero tiene que iniciar una jornada.
- La foto no se lee: que saque otra con luz y el ticket estirado, y complete los datos a mano.
- No sabe si se guardó: que mire sus cargas antes de repetirla. Si quedó dos veces, anulá una.
Si no hay forma, usá Registrar carga con el ticket que te mande.`),
  f("g-sueldos-avisos", ADMIN, "Una liquidación pide revisar algo o al chofer le falta un servicio", "cambio la informacion recalcula falta cargar rendicion del mes aviso sueldo liquidacion servicio no cuenta",
    `- «Cambió la información: recalculá»: alguien corrigió una jornada o un servicio. Recalculá y volvé a revisar.
- «Falta cargar la rendición del mes»: completá el efectivo en Rendiciones y datos. Si no rindió nada, va 0.
- Al chofer le falta un servicio: fijate que esté finalizado y a su nombre. Cuenta en el día en que inició la jornada, no en el que la terminó. Si hubo relevo, la entrega tiene que estar registrada.`),
  f("p-alertas", ADMIN, "Qué hay en la campana de Alertas", "campanita alertas notificaciones urgente para revisar numero rojo marcar vista vencido incidente faltante panel",
    `Tocá la campana, arriba a la derecha. El número cuenta sólo lo urgente.
- Urgente: servicios sin asignar o atrasados, documentos y services vencidos, faltantes de efectivo del día e incidentes graves.
- Para revisar: el resto, como kilómetros cargados a mano y rendiciones sin aprobar.
- Cada alerta tiene un botón que te lleva a resolverla. Marcar vista la saca de la lista, pero no la resuelve.
Al pie están el volumen, los sonidos y los avisos con AuxiliOS cerrado.`),
  f("p-alertas-km", ADMIN, "Aprobar o rechazar kilómetros cargados a mano", "alerta km manual coincide foto aprobar juntos rechazar nota odometro campana",
    `1. Tocá la campana y buscá Kilómetros cargados a mano.
2. Los que coinciden con la foto se aprueban juntos con Aprobar y Confirmar.
3. En los que no coinciden o no tienen lectura, tocá Revisar. Con Ver jornada comparás con la foto.
4. Tocá Aprobar o Rechazar y escribí el motivo.
Si el número está mal, corregilo además con Editar jornada.`),
  f("p-alertas-op", ["operador"], "Qué hay en la campana de Alertas", "campanita alertas notificaciones numero rojo marcar vista sin asignar atrasado panel",
    `Tocá la campana, arriba a la derecha. Muestra los servicios sin asignar y los atrasados, y el número dice cuántos hay.
Con Asignar o Ver servicio vas directo a resolverlo. Marcar vista lo saca de la lista, pero no lo resuelve.
Al pie están el volumen, los sonidos y los avisos con AuxiliOS cerrado.`),
];
