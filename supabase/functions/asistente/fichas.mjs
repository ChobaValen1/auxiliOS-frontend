// AuxiliOS · Lo que sabe el asistente de ayuda. Cada ficha dice para qué roles es: el chofer nunca recibe las de Administración.
// Para corregir o agregar una respuesta se edita acá y se vuelve a desplegar la función.
// claves: otras palabras con las que alguien lo preguntaría. No se muestran.
import { PANTALLAS } from "./pantallas.mjs";
import { GUIA } from "./guia.mjs";

const TODOS = ["chofer", "operador", "administracion"], CHOFER = ["chofer"], OFICINA = ["operador", "administracion"], OPERADOR = ["operador"], ADMIN = ["administracion"];
const f = (id, roles, titulo, claves, texto) => ({ id, roles, titulo, claves, texto });

export const FICHAS = [
  ...PANTALLAS,
  ...GUIA,
  /* ── Chofer ── */
  f("ch-primera-vez", CHOFER, "Es mi primera vez con la app", "primera nuevo empezar usar arrancar sistema aprender por donde empiezo como funciona no entiendo nada ayuda",
    `Un día de trabajo tiene cuatro momentos:
1. Elegí tu camión y en Km tocá Iniciar jornada, con la foto del tablero.
2. En Servicios te aparecen los viajes. Cuando llegás, tocá Llegué al origen y después Completar remito.
3. Si cargás combustible, registralo en el momento con la foto del ticket.
4. Al terminar, en Km tocá Cerrar jornada, con la foto del tablero.
Podés preguntar por cualquiera de esos pasos.`),
  f("ch-iniciar-jornada", CHOFER, "Iniciar la jornada", "arrancar empezar abrir dia turno km odometro foto camion",
    `1. Elegí tu camión. Para cambiarlo: engranaje › Cambiar de camión.
2. Entrá a Km y tocá Iniciar jornada.
3. Sacá la foto del tablero, con el kilometraje completo. Es obligatoria.
4. Revisá el número que leyó la app. Si no coincide con el tablero, corregilo a mano.
5. Confirmá. En los móviles 120 y 122 también se piden las horas de motor.`),
  f("ch-km-menor", CHOFER, "Dice que el kilometraje es menor al último registrado", "no me deja iniciar arrancar odometro km mal numero error menor ultimo cierre verifica",
    `Mensaje: «El KM ingresado es menor al último registrado».
1. Volvé a mirar el tablero y revisá que hayas puesto todos los números.
2. Si tu número está bien, el equivocado quedó en un registro anterior. Mandale a Administración la foto del tablero para que lo corrija.
3. Cuando te avisen, recargá la app y probá de nuevo.
No pongas un kilometraje inventado para poder arrancar: el error vuelve a aparecer en la jornada siguiente.`),
  f("ch-jornada-abierta", CHOFER, "Dice que ya hay una jornada abierta o que ya la registraste", "ya tenes una jornada activa en curso camion ocupado otro chofer no me deja iniciar",
    `- «Ya tenés una jornada activa en curso»: te quedó una sin cerrar. Cerrala desde Km y después iniciá la nueva.
- «Este camión ya tiene una jornada abierta»: otro chofer no la cerró. Avisá a Administración, o salí con otro camión libre.
- «Ya registraste tu jornada con el camión»: ya hiciste una jornada con ese camión en esa fecha. Si tenés que seguir, pedile a Administración que la reabra.`),
  f("ch-grilla", CHOFER, "Me pide un motivo porque no coincide con la Grilla", "abrir jornada igual turno franco horario grilla motivo",
    `No estás bloqueado. La Grilla tenía otro camión u otro turno para vos. Escribí el motivo y tocá Abrir jornada igual.`),
  f("ch-cerrar-jornada", CHOFER, "Cerrar la jornada", "terminar finalizar turno fin dia km final rendir efectivo gastos",
    `1. Entrá a Km y tocá Cerrar jornada.
2. Sacá la foto del tablero y revisá el kilometraje final.
3. Confirmá.
4. Se abre la rendición de efectivo. Si pagaste algo en efectivo, cargá el gasto y el motivo, y tocá Guardar gastos. Si no, tocá Omitir.`),
  f("ch-cerre-por-error", CHOFER, "Cerré la jornada por error", "deshacer reabrir volver abrir equivoque cerre sin querer",
    `En los primeros 5 minutos podés deshacer el cierre desde tu teléfono.
Si ya pasó ese tiempo, pedile a Administración que la reabra. Después vas a tener que cerrarla de nuevo, con la foto y el kilometraje final.`),
  f("ch-jornada-mal", CHOFER, "Puse mal un dato en la jornada", "corregir editar kilometraje hora camion equivocado otro movil me equivoque",
    `Avisale a Administración con el dato correcto y la foto del tablero: el kilometraje y la hora los corrige Administración.
Si iniciaste con el camión equivocado, avisá antes de cargar servicios o combustible. Así es más fácil de arreglar.`),
  f("ch-servicio-no-aparece", CHOFER, "No me aparece el servicio", "no veo viaje asignado lista vacia donde esta falta",
    `1. Entrá a Servicios y tocá actualizar, con buena señal.
2. Mirá más abajo: los que son para más tarde quedan entre los programados.
3. Si no está, preguntale a Operaciones si te lo asignaron a vos.
No lo cargues por tu cuenta con «Sin asignación» mientras tanto: así se duplican los servicios.`),
  f("ch-hacer-remito", CHOFER, "Hacer un servicio y su remito", "completar remito llegue al origen firma firmar socio cliente pasos como",
    `1. En Servicios, abrí el servicio.
2. Cuando llegás, tocá Llegué al origen.
3. Tocá Completar remito y cargá los datos del vehículo, el recorrido, los peajes y excedentes, y los datos del socio.
4. Marcá las confirmaciones, pedile la firma al socio en el recuadro y enviá.
Necesitás tener la jornada iniciada con el camión asignado.`),
  f("ch-no-deja-remito", CHOFER, "No puedo empezar el remito", "error inicia la jornada movil asignado sin terminar primero empeza servicio activo anulado",
    `- «Iniciá la jornada con el móvil asignado»: no tenés la jornada abierta, o es con otro camión. Iniciala con el camión del servicio, o pedile a Operaciones que lo cambie.
- «Tenés el servicio sin terminar» o «Tenés el remito sin terminar»: terminá primero ese.
- «Primero empezá el servicio…»: tenés varios y se hacen en orden. Empezá por el que indica.
- «Ya tenés un servicio activo»: quisiste cargar uno sin asignación. Usá el que ya tenés asignado.
- «Este remito fue anulado»: Operaciones pidió uno nuevo. Actualizá Servicios y hacelo de nuevo.
- «Operaciones debe definir el formato de cobro de peajes»: avisale a Operaciones.`),
  f("ch-no-deja-firmar", CHOFER, "No me deja firmar o enviar el remito", "faltan confirmaciones origen destino google maps firma no se pudo enviar senal",
    `- «Faltan confirmaciones»: marcá todas las confirmaciones y firmá dentro del recuadro.
- «Seleccioná origen y destino desde Google Maps»: escribí la dirección y tocá una de las sugerencias. Escribirla sola no alcanza.
- «No se pudo enviar el remito»: los datos y la firma siguen en la pantalla. No la cierres y reintentá con mejor señal.`),
  f("ch-remito-mal", CHOFER, "Firmé el remito con un dato mal", "corregir remito firmado error peaje excedente importe equivocado cambiar",
    `Después de la firma ya no podés corregirlo vos. Avisale a Operaciones qué está mal.
Si hay que hacerlo de nuevo, el cliente tiene que volver a firmar. Avisá antes de que se vaya del lugar.`),
  f("ch-servicio-no-se-hizo", CHOFER, "Llegué y el servicio no se hizo", "activado cliente no estaba cancelo no se pudo cargar vehiculo falso flete",
    `1. Abrí el servicio.
2. Tocá Marcar activado (en uno sin asignación dice «Marcar como activado») y elegí el motivo.
Operaciones después lo finaliza. No pidas que lo anulen: un servicio activado se cobra.`),
  f("ch-sin-asignacion", CHOFER, "Cargar un servicio sin asignación", "crear servicio nuevo por mi cuenta sin asignar cargar yo",
    `Usalo solo si hiciste un servicio que Operaciones no te cargó. Antes, preguntales: si ya lo tienen, se duplica.
1. En Servicios, tocá Sin asignación.
2. Completá el vehículo y el recorrido, y después los datos del socio y la firma.
Operaciones lo revisa y lo asocia a su servicio.`),
  f("ch-duplicado", CHOFER, "Cargué un servicio repetido", "duplicado dos veces anular borrar ingreso equivoque",
    `- Si lo cargaste vos y todavía no lo firmaste: abrilo, tocá Anular este ingreso y elegí «Lo cargué repetido».
- Si ya está firmado, no lo podés anular. Avisale a Operaciones, que lo asocia al servicio correcto sin perder la firma.`),
  f("ch-peajes", CHOFER, "Cargar peajes y excedentes", "peaje excedente cobrar cliente prestadora agregar gasto",
    `Se cargan en el remito, en Peajes y excedentes.
- Cargá sólo los peajes de origen a destino.
- «A cargo de la prestadora»: no se los cobres al socio.
- «Cobro al cliente»: elegí cómo pagó, ahí mismo.
Si dice «A definir por Operaciones», avisales antes de seguir.`),
  f("ch-relevo", CHOFER, "Servicio con relevo entre dos choferes", "enganche entregar recibir vehiculo punto de encuentro segundo chofer",
    `Es un solo servicio y un solo remito.
- El primer chofer hace el remito con el cliente, cobra y lleva el vehículo al punto de encuentro.
- El segundo chofer no hace remito. Tiene que tener la jornada iniciada con su móvil para poder recibir el vehículo, y al final marca la entrega en destino.
Si se olvidaron de registrar la entrega, avisen a Operaciones.`),
  f("ch-combustible", CHOFER, "Cargar combustible", "nafta gasoil ticket litros cargar surtidor factura foto",
    `1. Entrá a Camión › Ver mis cargas de combustible y tocá Cargar combustible. Si no tenés la jornada abierta, el botón de Camión dice Cargar combustible o ver mis cargas.
2. Sacá la foto del ticket, estirado y con luz. Es obligatoria.
3. La app completa lo que puede leer y te pregunta lo que falta. Revisá la fecha, los litros y el precio.
4. Los km son los del tablero, no los del ticket.
5. Confirmá.
La carga va a la jornada de la fecha del ticket. Si esa jornada ya está cerrada, la app completa los km sola.`),
  f("ch-combustible-error", CHOFER, "No me deja guardar la carga de combustible", "ticket error km ultimo registrado fecha posterior jornada valida repetida borrosa no lee",
    `- «Pusiste… km. En la jornada del… el tablero…»: poné el número completo del tablero, no el del ticket. El mensaje dice entre qué valores tiene que estar. Fijate también que la fecha sea la del ticket. Si el km de la jornada está mal, avisá a Administración.
- «La fecha no puede ser posterior a hoy»: poné la fecha impresa en el ticket.
- «Todavía no tenés jornadas para asociar la carga»: iniciá primero una jornada con ese camión.
- «Sin señal no podemos buscar tu camión»: probá de nuevo con señal.
- La foto no se lee: sacá otra con luz y completá los datos a mano.
- No sabés si se guardó: mirá tu historial de cargas antes de repetirla.`),
  f("ch-camara", CHOFER, "Falla la cámara o se pierde la foto", "camara permiso no abre se cierra reinicia foto galeria lee mal",
    `- Sin permiso: habilitá la cámara en los ajustes del navegador, o elegí la foto de la galería.
- La app se reinicia al sacar la foto: volvé a entrar. Suele recuperar la foto y los datos; si falta la foto, sacala de nuevo.
- Lee mal el número: corregilo a mano. Los km son los del tablero; los litros y el importe, los del ticket.`),
  f("ch-sin-senal", CHOFER, "No tengo señal, o dice «Pendiente de sincronizar»", "offline internet conexion pendiente sincronizar no se envia datos",
    `La jornada, el remito y la carga de combustible quedan guardados en el teléfono y se envían cuando vuelve la señal.
Hasta que se envíen, no los cargues de nuevo, no cierres sesión, no borres los datos del navegador y no desinstales la app.
Con buena señal, abrí la app y esperá.`),
  f("ch-avisos", CHOFER, "No me llegan los avisos o no suena", "notificaciones sonido campana aviso telefono iphone volumen",
    `1. Tocá el engranaje y entrá a Notificaciones.
2. Activá los avisos y tocá «Mandarme una de prueba».
En iPhone solo funcionan si agregaste AuxiliOS a la pantalla de inicio.
Aunque no suene, los servicios te aparecen igual en la app.`),
  f("ch-efectivo", CHOFER, "Efectivo por rendir", "plata rendicion rendir cobrado gastos debo pendiente dinero",
    `En el Panel, «Mi plata del mes» muestra lo que cobraste y lo que falta rendir. Tocá «Ver de qué jornadas» para el detalle por día.
Si un número no coincide con lo que entregaste, hablalo con Administración: ahí se registra el efectivo que presentaste.`),
  f("ch-sueldo", CHOFER, "Me falta un servicio en el sueldo", "liquidacion comision pago cuanto cobro mes sueldo falta viaje",
    `Un servicio cuenta cuando está finalizado y a tu nombre, y va en el día en que iniciaste la jornada.
Lo que ves en el Panel es un estimado. El monto final lo confirma Administración. Si falta uno, pasales el número de servicio y la fecha.`),
  f("ch-incidente", CHOFER, "Reportar un problema del camión", "incidente falla rotura choque averia mecanico taller neumaticos frenos pinche pinchada goma rueda bateria motor",
    `Entrá a Camión, tocá Reportar incidente y contá qué pasó.
Si no podés seguir o hay un riesgo, llamá primero a Operaciones.`),

  /* ── Cuenta ── */
  f("no-puedo-entrar", TODOS, "No puedo entrar o me olvidé la contraseña", "login ingresar clave contrasena dni email suspendida demasiados intentos bloqueado",
    `- Si entrás con el DNI y falla, probá con el email.
- «Demasiados intentos»: esperá 5 minutos.
- «Esta cuenta está suspendida»: hablá con Administración.
- Si olvidaste la contraseña, pedile a Administración un enlace para poner una nueva. Necesita 12 caracteres como mínimo, con letras y números.
No le pases tu contraseña a nadie.`),
  f("se-cierra-sesion", TODOS, "Se me cierra la sesión sola", "me saca desloguea pide entrar otra vez recargar",
    `1. Abrí AuxiliOS con buena señal y recargá la página.
2. Volvé a entrar.
Si se repite, avisale a Administración qué equipo usás y a qué hora te pasó.`),
  f("app-no-anda", TODOS, "La app no anda o queda en blanco", "error pantalla blanca lenta no carga caida sistema",
    `1. Recargá la página.
2. Probá con otra conexión: wifi o datos.
3. Preguntale a otra persona si le pasa lo mismo.
Si no le anda a nadie, avisá a Administración en el momento. Mientras tanto anotá chofer, camión, hora, kilómetros y datos de cada servicio, y guardá las fotos para cargarlos después.`),

  /* ── Operador y Administración: servicios ── */
  f("of-crear-servicio", OFICINA, "Cargar un servicio nuevo de una prestadora", "crear cargar cargo agregar ingresar alta servicio nuevo viaje pedido asistencia sos ike cardinal",
    `1. En Servicios › Servicios, tocá Nuevo servicio y elegí Prestadora.
2. Poné el N° de prestación principal, la fecha y la hora.
3. Elegí la prestadora, la base y el tipo de servicio.
4. Cargá el origen y el destino, y elegí el formato de cobro de peajes.
5. Si ya sabés quién va, elegí el chofer y el móvil. Si no, dejalos en Sin asignar.
6. Tocá Crear servicio.
Los campos con asterisco son obligatorios. Antes de cargarlo, buscá el número: si el chofer ya lo creó, aparece en Remitos sin servicio, al lado de las pestañas, y se resuelve desde ahí.
Si paga el cliente y no una prestadora, elegí Particular en el primer paso.`),
  f("of-crear-particular", OFICINA, "Cargar un servicio particular", "crear nuevo particular cliente presupuesto precio sena pago anticipado sin prestadora",
    `1. En Servicios › Servicios, tocá Nuevo servicio y elegí Particular.
2. Cargá el nombre del cliente, el tipo de servicio, el origen y el destino.
3. Elegí Ahora o Programar.
4. Poné el precio total. La Calculadora te ayuda a armarlo.
5. Si pagó algo antes, elegí Seña o Pago total y el medio de pago. Abajo ves cuánto queda para cobrar en el lugar.
6. El móvil y el chofer son opcionales. Tocá Crear servicio.`),
  f("of-buscar-servicio", OFICINA, "Buscar un servicio o ver uno viejo", "encontrar donde esta historial finalizado anulado anterior patente numero cliente no lo encuentro ver",
    `1. En Servicios › Servicios, tocá la lupa y escribí el código, la patente, el cliente, el chofer o la dirección.
2. También podés filtrar por prestadora, chofer o móvil.
3. Los finalizados y los anulados no están en esa lista: tocá el reloj de arriba a la derecha, Historial de servicios.
Para ver todo el detalle, tocá la fila.`),
  f("of-editar-servicio", OFICINA, "Corregir los datos de un servicio", "editar modificar cambiar direccion origen destino patente cliente hora equivocado mal cargado",
    `1. En Servicios › Servicios, tocá los tres puntos de la fila y Editar.
2. Corregí el dato y tocá Guardar cambios.
Para cambiar el chofer, el móvil o el estado, tocá el estado en la fila.`),
  f("of-asignar", OFICINA, "No me deja asignar el chofer o el móvil", "asignar error jornada activa ocupado prestacion duplicada movil chofer",
    `- «El Móvil tiene una jornada activa con otro Chofer»: elegí al chofer que tiene la jornada con ese camión. Si quedó abierta por error, la cierra Administración.
- «El Chofer tiene una jornada activa con otro Móvil»: elegí el camión con el que está trabajando.
- «El Móvil ya está ocupado en otro servicio activo»: finalizá el anterior si ya terminó, o elegí otro.
- «PRESTACION_DUPLICADA»: ese número ya está cargado. Buscalo en Activos y en Historial. No cambies el número para que lo acepte.`),
  f("of-estado", OFICINA, "Cambiar el estado, reasignar o anular un servicio", "reasignar quitar asignacion arribar anular estado cambiar chofer",
    `En Servicios › Servicios, tocá el estado en la fila y elegí la acción: Reasignar, Quitar asignación, Arribar, Activado, Finalizar o Anular.
Las demás opciones están en los tres puntos, a la derecha.
Un servicio pasa por Sin asignar, Asignado, Arribado y Finalizado.`),
  f("of-finalizar", OFICINA, "Finalizar un servicio", "cerrar terminar revision y cierre diferencias peaje excedente sin remito firmado cobro particular",
    `1. Tocá el estado en la fila y elegí Finalizar.
2. Con remito firmado y sin diferencias, revisá el resumen y la hora de fin, que viene estimada y se puede corregir, y confirmá.
3. Con diferencias se abre «Revisión y cierre»: decidí cada peaje y excedente y quién lo paga, y tocá Guardar y finalizar.
4. Sin remito firmado, pedíselo primero al chofer. Si no es posible, usá «Cierre sin remito firmado» y explicá el motivo en Observaciones.
Si es un particular y no pagó, usá primero Registrar cobro.
Si rechazás un peaje del chofer que Operaciones también había cargado, revisá la tabla antes de guardar: se pueden borrar los dos. El motivo del rechazo no queda guardado: escribilo también en Observaciones.`),
  f("of-reabrir-servicio", OFICINA, "Se finalizó o se anuló un servicio por error", "reabrir quitar finalizado quitar anulado deshacer revertir facturado",
    `1. Buscá el servicio en Historial.
2. Tocá el estado, o los tres puntos, y elegí Quitar finalizado o Quitar anulado.
3. Leé el resumen y confirmá con Reabrir servicio.
4. Corregí y volvé a cerrarlo.
Si ya está facturado no se puede reabrir: consultá con Administración. Si era un activado, la opción es Revertir activado.`),
  f("of-remito-mal", OFICINA, "El remito está mal", "reemplazar remito corregir rehacer firma cargo peaje",
    `- Si es un cargo, corregilo en «Revisión y cierre» al finalizar.
- Si hay que hacerlo de nuevo, usá Reemplazar remito y escribí el motivo. El chofer tiene que completar y firmar uno nuevo, así que avisale antes de que el cliente se vaya.
Reemplazar solo se puede con el servicio asignado o arribado. Si está finalizado, primero reabrilo.`),
  f("of-ingreso-chofer", OFICINA, "Aparece un servicio creado por el chofer", "ingreso sin servicio asociar crear anular ingreso panel",
    `1. Buscá si el servicio ya existe, por patente o por número.
2. Si la app encontró uno parecido, tocá Asociar y revisá que sea el mismo.
3. Si no existe, tocá Crear servicio.
4. El tacho es Anular ingreso. Usalo solo si está repetido, fue un error o el cliente canceló. No se puede deshacer.`),
  f("of-duplicado", OFICINA, "Hay un servicio duplicado", "repetido dos veces mismo servicio anular asociar",
    `Primero confirmá que sea el mismo: número, patente, origen, destino y hora. Un número terminado en «-1» puede ser otro traslado.
- El chofer lo cargó repetido y no lo firmó: que toque Anular este ingreso.
- El chofer firmó en el repetido y el de Operaciones no tiene remito: no lo anules, perderías la firma. Asocialo al servicio existente.
- El de Operaciones ya tiene su remito firmado: usá Anular ingreso en el repetido.
- Operaciones lo cargó dos veces: anulá el que no tiene remito.
- Los dos tienen remito firmado, o alguno está facturado: no toques ninguno y consultá con Administración.
Para asociar, el servicio tiene que estar sin asignar, asignado o arribado, y con el mismo chofer y camión.`),
  f("of-relevo", OFICINA, "Se olvidaron de registrar la entrega de un relevo", "enganche segundo chofer entrega siguiente paso",
    `Tocá el estado del servicio y usá lo que aparece en «Siguiente paso». Hacelo antes de finalizar: si no, el servicio no se le cuenta al segundo chofer.
El segundo chofer necesita la jornada iniciada con su camión.`),
  f("of-no-aparece-chofer", OFICINA, "Al chofer no le aparece el servicio o no puede hacer el remito", "chofer dice no ve no puede empezar formato peajes",
    `- Fijate que esté asignado a esa persona y al camión con el que abrió la jornada.
- Si es para más tarde, lo ve abajo, entre los programados.
- «Operaciones debe definir el formato de cobro de peajes»: editá el servicio, elegí el formato y guardá.
- «Iniciá la jornada con el móvil asignado»: que inicie la jornada, o reasigná el servicio al camión que usa.
Que no lo cargue por su cuenta mientras tanto: así se duplican.`),
  f("of-sonidos", OFICINA, "Sonidos y avisos en la computadora", "notificaciones parlante volumen aviso campana",
    `Tocá la campana, arriba a la derecha. Al pie del panel prendés los sonidos, elegís el volumen y activás los Avisos con AuxiliOS cerrado. Chrome tiene que estar abierto para que lleguen.
Si dice que el navegador los tiene bloqueados, tocá el ícono a la izquierda de la dirección, permití las notificaciones y recargá la página.`),
  f("op-primera-vez", OPERADOR, "Es mi primera vez con el sistema", "primera nuevo empezar usar aprender por donde empiezo como funciona no entiendo nada ayuda",
    `Casi todo tu trabajo pasa en Servicios › Servicios:
1. Cargá los pedidos con Nuevo servicio.
2. Asigná el chofer y el móvil tocando el estado en la fila.
3. Seguí el servicio: pasa por Sin asignar, Asignado, Arribado y Finalizado.
4. Cuando el chofer manda el remito firmado, revisalo y finalizá el servicio.
En Inicio, el cuadro Para resolver te muestra lo que está esperando. Empezá por ahí cada día.
Podés preguntar por cualquiera de esos pasos.`),
  f("op-pedir-admin", OPERADOR, "Qué tenés que pedirle a Administración", "jornada corregir corrijo arreglar cerrar reabrir usuario contrasena combustible sueldo factura tarifa grilla permiso no puedo exportar excel planilla",
    `Con tu usuario no se puede:
- corregir, cerrar, reabrir ni anular jornadas;
- crear usuarios ni recuperar contraseñas;
- corregir cargas de combustible;
- ver o cambiar sueldos, facturación y tarifas;
- cambiar la Grilla (la podés mirar);
- exportar planillas a Excel.
Pedíselo a Administración con el chofer, el camión, la fecha y una captura o la foto del tablero.`),

  /* ── Administración ── */
  f("ad-primera-vez", ADMIN, "Es mi primera vez con el sistema", "primera nuevo empezar usar aprender por donde empiezo como funciona no entiendo nada ayuda",
    `El menú de la izquierda ordena todo:
- Resumen: lo que está pendiente hoy. Empezá por el cuadro Pendientes actuales: cada renglón te lleva a resolverlo.
- Servicios: cargar, asignar y finalizar servicios, y ver los remitos.
- Personal: Jornadas, Sueldos y Grilla.
- Camiones: Mantenimiento, Combustible y Documentación.
- Facturación: lo que se le cobra a cada prestadora.
- Configuración: usuarios, camiones, prestadoras y tarifas.
Podés preguntar cómo se hace cualquiera de esas cosas.`),
  f("ad-exportar", ADMIN, "Qué se puede exportar a Excel", "descargar bajar excel csv planilla exportar listado informe reporte pdf datos",
    `- Combustible: Camiones › Combustible, Exportar Excel.
- Jornadas: Personal › Jornadas, Exportar. Elegís las columnas y si querés Excel o CSV.
- Sueldos: Personal › Sueldos, Excel del mes o Planilla PDF.
- Servicios, peajes y excedentes: Facturación › Facturación, Excel.
- Facturas: Facturación › Facturas, Exportar.
- Arreglos: Camiones › Mantenimiento, pestaña Arreglos, Exportar a Excel.
- Remitos: Servicios › Remitos, tildá los que quieras y tocá Exportar o Descargar PDF.
En todos sale lo que tenés filtrado en la pantalla: elegí antes el período.`),
  f("ad-exportar-combustible", ADMIN, "Exportar las cargas de combustible", "descargar bajar excel planilla exportar cargas nafta gasoil listado informe",
    `1. Entrá a Camiones › Combustible.
2. Elegí el período. Si querés, filtrá también por camión, chofer o medio de pago.
3. Elegí la pestaña: Todas trae todas las cargas del período, sin las anuladas.
4. Tocá Exportar Excel.
Se descarga lo que está filtrado, con todas las páginas.`),
  f("ad-exportar-servicios", ADMIN, "Exportar los servicios a Excel", "descargar bajar excel planilla facturacion peajes prestadora listado informe viajes",
    `La pantalla Servicios no exporta. Se hace desde Facturación:
1. Entrá a Facturación › Facturación y elegí la prestadora y el período.
2. Tildá al menos un servicio: recién ahí aparece el botón Excel.
3. Tocá Excel y elegí: Selección de servicios, Servicios visibles, o Todo lo filtrado, que suma peajes y excedentes.
4. Elegí las columnas y su orden, y exportá.`),
  f("ad-grilla", ADMIN, "Cargar la Grilla de turnos", "grilla turnos francos semana mes asignar chofer camion horario copiar completar",
    `1. Entrá a Personal › Grilla y tocá Cargar grilla.
2. Elegí Carga rápida.
3. Elegí el chofer, el móvil y los días que trabaja. También podés marcar Franco o Taller.
4. Tocá Guardar.
Copiar semana repite esta semana en la siguiente. Generar mes siguiente copia el patrón del mes al próximo.`),
  f("ad-mantenimiento", ADMIN, "Cargar un arreglo de un camión", "mantenimiento taller service reparacion arreglo costo repuesto mecanico",
    `1. Entrá a Camiones › Mantenimiento y tocá Cargar arreglo.
2. Elegí el camión, la fecha y el kilometraje.
3. Indicá qué se hizo.
4. Completá el estado, el taller y el costo.
5. Revisá y tocá Guardar arreglo.`),
  f("ad-carga-automatica", ADMIN, "Prender o apagar la carga automática de pedidos", "automatico pedidos portal entrantes sos cardinal ike solos cargar prender apagar interruptor",
    `1. Entrá a Configuración › Servicios y abrí la pestaña Carga automática.
2. Tocá el interruptor y confirmá.
Prendida, los pedidos nuevos de los portales se guardan solos como «Sin asignar». Nunca asigna chofer ni móvil, y lo que no se pudo validar queda en ámbar para completar. Los que ya estaban en Entrantes se siguen cargando a mano.
Funciona mientras haya un AuxiliOS abierto y los portales estén abiertos en Chrome.`),
  f("ad-configuracion", ADMIN, "Dónde se configura cada cosa", "configurar cambiar tarifa precio prestadora peaje base camion alta tipo de servicio firma empresa campos obligatorios tercerizado",
    `Está todo en Configuración, abajo en el menú:
- Camiones: alta, edición y baja de vehículos.
- Personal / Choferes: alta y gestión de usuarios.
- Prestadoras: datos, servicios habilitados y parámetros de facturación.
- Tarifas: valores y desde cuándo rigen, por prestadora.
- Peajes, Bases geográficas, Tipos de servicio y Tercerizados.
- Servicios: qué campos son obligatorios al cargar un servicio.
- Datos de empresa y firma: lo que sale impreso en los remitos.
Ojo: un cambio de tarifa modifica lo que se factura. Revisá la fecha de vigencia antes de guardar.`),
  f("ad-jornada-inicio", ADMIN, "Un chofer no puede iniciar la jornada", "km menor ultimo registrado ya tiene jornada abierta camion error mensaje",
    `Pedile una captura del mensaje.
- «Ya tenés una jornada activa»: que la cierre, o cerrala vos.
- «Este camión ya tiene una jornada abierta»: otro chofer no cerró. Confirmá con esa persona y cerrá su jornada.
- «Ya registraste tu jornada con el camión»: si tiene que seguir, reabrila.
- «El KM ingresado es menor al último registrado»: hay un kilometraje equivocado en un registro anterior del camión. Mirá la ficha del odómetro alto.
- Pide confirmar un salto grande de km: que revise el número y, si está bien, toque de nuevo.
- Pide un motivo por la Grilla: no está bloqueado. Escribe el motivo y toca Abrir jornada igual.
- Pide foto u horas de motor: la foto es obligatoria, y las horas se piden en los móviles 120 y 122.
No cambies el kilometraje desde Configuración › Camiones: fija una base nueva para el camión.`),
  f("ad-cerrar-jornada", ADMIN, "Cerrar una jornada que quedó abierta", "chofer olvido cerrar jornada abierta",
    `1. Confirmá con el chofer que terminó y pedile la hora y el kilometraje final, con foto del tablero.
2. En Personal › Jornadas, abrí la jornada y tocá Cerrar jornada.
3. Completá el kilometraje final y la hora de fin en 24 horas.
4. Elegí el motivo y confirmá.
La rendición de efectivo no se completa sola: hay que pedírsela. No inventes la hora ni los kilómetros: si el chofer no contesta y nadie necesita el camión, dejala abierta hasta hablar.`),
  f("ad-corregir-jornada", ADMIN, "Corregir un kilometraje o un horario de una jornada", "editar jornada dato mal hora km sueldo aprobado",
    `1. En Personal › Jornadas, abrí la jornada y compará el dato con la foto del tablero.
2. Tocá Editar jornada, corregí solo lo que está mal y elegí el motivo.
3. Mirá «Vas a cambiar» y tocá Guardar corrección.
En una jornada abierta, el final se carga con Cerrar jornada.
Si avisa que son más de 1.500 km o más de 16 horas, volvé a mirar antes de confirmar.
Si avisa que el sueldo de ese mes ya está aprobado o pagado, no cambia solo: queda marcado para revisar.`),
  f("ad-odometro-alto", ADMIN, "El odómetro quedó más alto que el real", "km de mas numero mal leido foto ia camion frena kilometraje mayor",
    `1. Pedile al chofer una foto actual del tablero.
2. En Personal › Jornadas, compará las últimas jornadas de ese camión con sus fotos. Mirá también sus cargas en Camiones › Combustible.
3. Corregí el registro equivocado con Editar jornada, o la carga de combustible. Si el error pasó a la jornada siguiente, corregí las dos, desde la más vieja.
4. Pedile al chofer que recargue y pruebe. El kilometraje del camión se recalcula solo.
No le pidas que ponga un número inventado para poder salir. Si tiene que salir ya, que use otro camión libre.`),
  f("ad-reabrir-jornada", ADMIN, "Reabrir una jornada", "chofer cerro por error volver abrir",
    `1. Abrí la jornada y tocá Reabrir jornada.
2. Elegí el motivo y confirmá.
3. Avisale al chofer que tiene que cerrarla y rendir de nuevo: el kilometraje final y la hora de fin se borran.
No deja si el chofer o el camión ya tienen otra jornada abierta, ni si la rendición ya fue revisada. En el primer caso, cerrá antes la otra; en el segundo, usá Editar jornada.`),
  f("ad-jornada-equivocada", ADMIN, "La jornada se abrió con otro chofer o camión", "anular jornada movil equivocado cambiar chofer",
    `El chofer, el camión y la fecha no se cambian desde la app.
- Si la jornada no tiene servicios, combustible ni gastos: tocá Anular jornada y que el chofer inicie la correcta.
- Si ya tiene registros: no la anules y pasale el caso a quien mantiene AuxiliOS.
Una jornada anulada se recupera desde el botón Jornadas anuladas.`),
  f("ad-fecha-corrida", ADMIN, "La jornada aparece con la fecha del día siguiente", "fecha mal noche 21 dia siguiente",
    `Es un error conocido: les pasa a las jornadas que se inician después de las 21:00. El chofer puede trabajar igual.
No la anules. Anotá el chofer, el camión y la hora real de inicio, y pasale el caso a quien mantiene AuxiliOS.
Si al otro día no puede iniciar con el mismo camión porque ya la registró, avisá en el momento. Si es urgente, puede salir con otro camión libre.`),
  f("ad-acceso", ADMIN, "Recuperarle el acceso a alguien", "contrasena clave enlace llave olvido usuario",
    `1. Entrá a Configuración › Usuarios y permisos › Personal / Choferes.
2. Si figura suspendido, averiguá por qué antes de reactivarlo.
3. Tocá la llave, después Generar enlace y Copiar enlace.
4. Mandáselo solo a esa persona. Es temporal: si no funciona, generá otro.
No pidas contraseñas ni entres con la cuenta de otro.`),
  f("ad-usuarios", ADMIN, "Dar de alta o suspender a alguien", "crear usuario nuevo chofer operador baja suspender reactivar email existe",
    `En Configuración › Usuarios y permisos › Personal / Choferes.
- Alta: tocá Nuevo y cargá nombre, email, DNI y rol. La persona recibe un email para poner su contraseña. Si el email ya existe, buscá esa cuenta en vez de crear otra.
- Suspender: tocá el símbolo de prohibido. Si es chofer, primero cerrá su jornada. No se borra su historial y se puede reactivar.`),
  f("ad-combustible", ADMIN, "Revisar o corregir una carga de combustible", "ticket para revisar litros precio anular restaurar duplicada",
    `1. En Camiones › Combustible, abrí la pestaña Para revisar.
2. Tocá Ver ticket y compará litros, importe, fecha y medio de pago.
3. Compará el kilometraje con el de la jornada de ese día. Vale el de la jornada.
4. Con el lápiz corregís la carga y elegís el motivo. Si está repetida, usá Anular: se recupera con Restaurar.
Si el chofer no pudo cargarla, usá Registrar carga con el ticket que te mande.`),
  f("ad-sueldos", ADMIN, "Calcular los sueldos del mes", "liquidacion liquidar recalcular rendicion novedades aprobar pagar falta servicio",
    `1. En Personal › Sueldos, revisá antes que no queden jornadas abiertas ni servicios sin finalizar.
2. Tocá Calcular el mes o Recalcular.
3. En Rendiciones y datos, cargá el efectivo que presentó cada chofer. Si no rindió nada, va 0.
4. Agregá adelantos, bonos y descuentos.
5. Revisá y aprobá las que estén listas. Usá Pagar solo cuando el pago ya se hizo.
«Cambió la información: recalculá»: alguien corrigió una jornada o un servicio.
No uses Reabrir en una liquidación pagada: borra el pago registrado.`),
];
