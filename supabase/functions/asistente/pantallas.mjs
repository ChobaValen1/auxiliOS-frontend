// AuxiliOS · Qué hay en cada pantalla (filtros, pestañas, botones) y cómo se hace lo que no es un problema. Sale de recorrer la app; se suma a fichas.mjs.
// Si cambia una pantalla, se corrige acá y se vuelve a desplegar la función.
const TODOS = ["chofer", "operador", "administracion"], CHOFER = ["chofer"], OFICINA = ["operador", "administracion"], OPERADOR = ["operador"], ADMIN = ["administracion"];
const f = (id, roles, titulo, claves, texto) => ({ id, roles, titulo, claves, texto });

export const PANTALLAS = [
  /* ── Chofer ── */
  f("p-ch-panel", CHOFER, "Qué muestra el Panel del chofer", "inicio mes anterior flechas presentismo estimado mi plata resumen rendimiento km recorridos cuantos servicios hice",
    `Es el resumen de tu mes. Con las flechas al lado del mes ves los anteriores.
- Arriba, si tenés la jornada abierta o no.
- Mi plata del mes: efectivo cobrado, gastos, lo rendido y lo que falta.
- El sueldo estimado a hoy, con el sueldo fijo, los servicios, los km y las comisiones que te correspondan.
- Tus servicios y remitos firmados o sin firmar, y Ver todos los remitos.
- Mi camión: km, litros, gasto en combustible y rendimiento.
- Presentismo: tocá un día para ver el detalle.`),
  f("p-ch-km", CHOFER, "Qué hay en Km y dónde veo mis jornadas anteriores", "registro diario historial jornadas viejas actividad 7 dias 30 dias kilometros hice",
    `En Km iniciás y cerrás la jornada. Debajo está tu actividad de los últimos 7 o 30 días, y Ver historial muestra tus jornadas anteriores.
Los datos de una jornada ya cargada los corrige Administración.`),
  f("p-ch-camion", CHOFER, "Qué hay en Camión y cómo veo mis cargas de combustible anteriores", "estado movil historial cargas mes nafta gasoil litros service taller",
    `En Camión ves el estado de tu móvil y tenés dos botones: Reportar incidente y Ver mis cargas de combustible. Ahí están todas tus cargas, por mes, y también se agrega una nueva.`),
  f("p-ch-documentos", CHOFER, "Ver o subir documentos", "docs documentacion vtv poliza seguro cedula licencia registro carnet vencimiento vencido papeles camion control ruta",
    `Entrá a Docs. Arriba elegís Camión o Chofer, y podés mirar los que están por vencer o vencidos.
- Camión: los papeles del móvil, para mostrarlos si te paran. Los carga Administración.
- Chofer: tus documentos. Podés subir uno con Subir documento.
Si falta un papel del camión o está vencido, avisale a Administración.`),
  f("p-ch-servicios", CHOFER, "Qué hay en Servicios y cómo veo los que ya hice", "remitos historial activos finalizados anteriores viejos programados actualizar ver remito",
    `- Activos: los que tenés para hacer. Los que son para más tarde quedan entre los programados.
- Historial: los que ya hiciste. Abrí uno y tocá Ver remito.
- Sin asignación: para cargar un servicio que Operaciones no te cargó.
- Actualizar: trae los cambios.`),
  f("p-ch-grilla", CHOFER, "Ver mis turnos y francos en la Grilla", "horario cuando trabajo que dia me toca franco semana mi semana notas companeros",
    `Entrá a Grilla. Mi semana muestra tus días, el camión y el horario, y también la grilla completa. Con Ver notas leés lo que dejó anotado la oficina.
Sólo se puede mirar: si hay que cambiar un turno, hablalo con Operaciones o Administración.`),
  f("p-ch-cuenta", CHOFER, "Mi cuenta: cambiar de camión, contraseña, tema o cerrar sesión", "engranaje configuracion ajustes clave nueva claro oscuro pantalla notificaciones licencia contacto salir otro movil modo noche",
    `Tocá el engranaje. Ahí están:
- Ver licencia y contacto.
- Cambiar de camión: hacelo antes de iniciar la jornada.
- Notificaciones: para que te avise de los servicios nuevos.
- Pantalla: Claro u Oscuro.
- Contraseña: para cambiarla.
- Cerrar sesión. Antes fijate que no tengas nada pendiente de enviar.`),
  f("p-ch-particular", CHOFER, "Cobrarle a un cliente particular", "saldo cobro medio de pago efectivo transferencia tarjeta dos medios no pago presupuesto sena",
    `Se hace en el paso de cobro del remito. Muestra el saldo que falta pagar.
- Elegí Un medio o Dos medios, si paga una parte de cada forma.
- Si no pagó, tocá No cobré y escribí por qué. El saldo queda pendiente para Administración.
- Si pagaste algo más en el camino, cargalo ahí mismo.
Si dice que el presupuesto ya está pago, no le cobres nada.`),

  /* ── Todas las personas de la oficina ── */
  f("p-menu", OFICINA, "Qué hay en el menú y en la barra de arriba", "donde esta pantallas navegar moverse botones campana sol menu lateral izquierda secciones encontrar",
    `El menú está a la izquierda y agrupa las pantallas: tocá un grupo, como Servicios o Camiones, y se abre lo que tiene adentro. Abajo de todo están el Historial y Cerrar sesión.
Arriba a la derecha:
- El sol o la luna cambia entre tema claro y oscuro.
- La campana abre las Alertas. Al pie están los sonidos y los avisos.`),
  f("p-tema", OFICINA, "Cambiar entre tema claro y oscuro", "modo noche colores pantalla negra blanca sol luna apariencia",
    `Tocá el sol o la luna, arriba a la derecha. El cambio vale sólo para tu computadora.`),
  f("p-periodo", OFICINA, "Elegir el período o las fechas de una pantalla", "periodo fecha mes rango desde hasta semana ayer hoy anterior filtrar por fecha cambiar mes calendario personalizado",
    `Tocá el botón que muestra el mes o dice «Todos los períodos». Se abre una lista con tres maneras:
- Rápido: Hoy, Ayer o Esta semana.
- Mes: tocá el que quieras.
- Período personalizado: poné Desde y Hasta y tocá Aplicar.
La pantalla se actualiza sola y lo que exportes sale con ese período.
En Combustible es una lista llamada Período, y para fechas sueltas está Elegir fechas. En la Grilla y en Sueldos se cambia de mes con las flechas.`),
  f("p-filtros", OFICINA, "Filtrar, buscar y ordenar una lista", "filtro filtrar buscador lupa ordenar mayor menor columna titulo limpiar quitar filtros no aparece nada lista vacia tabla paginas filas",
    `- Buscar: escribí en el buscador de arriba de la lista.
- Filtrar: elegí en las listas de arriba, como prestadora, chofer o móvil. Se pueden usar varias juntas.
- Ordenar: tocá el título de la columna. Si lo tocás otra vez, se da vuelta el orden.
- Ver todo de nuevo: tocá Limpiar o volvé cada lista a Todos.
Si no aparece nada, casi siempre quedó un filtro puesto o un período que no corresponde.`),
  f("p-columnas", OFICINA, "Elegir qué columnas se ven en una tabla", "personalizar columnas ocultar mostrar agregar sacar orden compacta amplia vista tamano letra guardar para mi",
    `Tocá Columnas o Personalizar columnas, arriba de la tabla. Marcá las que querés ver y cambiá el orden.
En Servicios, desde ahí también elegís la vista Compacta o Amplia, cuánto detalle ver del origen y el destino, y Restablecer anchos. Guardar para mí deja esa vista sólo en tu usuario.`),
  f("p-servicios", OFICINA, "Qué hay en la pantalla Servicios", "pestanas todos demorados en curso entrantes por revisar sin asignar asignados arribados via lupa mapa lista historial tres puntos demorado tarde actualizar colores",
    `Son los servicios en curso y los pedidos que llegan de los portales. Las pestañas los separan: Todos, Demorados, En curso, Entrantes y Por revisar.
- Arriba: la lupa para buscar, los filtros de Prestadora, Chofer, Móvil y Vía, y Lista o Mapa.
- El reloj abre el Historial, con los finalizados y anulados.
- Tocando la fila ves el servicio completo. Tocando el estado lo cambiás o reasignás.
- Los tres puntos tienen Editar, Ver recorrido y Anular.
- Demora restante es lo que falta para la hora prometida: amarillo si está por vencer o recién venció, rojo si ya venció. «-20 min» quiere decir que venció hace 20 minutos.
- Si un chofer hizo un remito sin servicio, al lado de las pestañas aparece Remitos sin servicio, para asociarlos o crearlos.`),
  f("p-atencion", OFICINA, "Qué son las pestañas Demorados, Entrantes y Por revisar", "urgente demorado atrasado vencido pedido portal nuevo atencion que significa pestana",
    `- Demorados junta los que ya pasaron la hora prometida o están por pasarla.
- Entrantes son los pedidos que llegaron del portal de la prestadora y todavía no están cargados como servicio.
- Por revisar son los que esperan que los cierres: con remito firmado, activados o con un documento observado.
Un servicio puede estar en Todos y también en una de ellas: no está repetido.`),
  f("p-mapa", OFICINA, "Ver los servicios en el mapa o el recorrido de uno", "mapa ubicacion ruta recorrido km distancia donde queda",
    `En Servicios › Servicios, cambiá de Lista a Mapa para ver los que están en curso.
Para un servicio puntual, tocá los tres puntos de la fila y Ver recorrido: muestra el origen, el destino y los kilómetros.
El mapa ubica los servicios, no muestra dónde está cada camión en el momento.`),
  f("p-campos-servicio", OFICINA, "Qué significa cada dato al cargar un servicio", "formulario nuevo servicio numero prestacion demora arribo fin logistica tercerizada adicional enganchado relevo asfalto ripio observaciones obligatorio campo que pongo",
    `- N° de prestación principal: el que da la prestadora.
- Demora: el tiempo de llegada prometido. Arribo y Fin son las horas reales.
- Base: desde dónde sale, y con la que se calculan los km.
- Logística: Propia si va un chofer de la empresa, Tercerizada si va otro.
- Prestaciones adicionales: otros trabajos del mismo servicio, con su número.
- KM asfalto y ripio: los del recorrido.
- Servicio enganchado: se hace junto con otro en el mismo viaje.
- Servicio con relevo: lo empieza un chofer y lo termina otro.
- Observaciones: lo que tenga que saber el chofer o la oficina.
Los que tienen asterisco son obligatorios.`),
  f("p-formato-peajes", OFICINA, "Elegir quién paga los peajes de un servicio", "peaje formato cobro cargo cliente prestadora uno y uno excedente quien paga",
    `En el formulario del servicio, en Peajes, elegí el formato:
- A cargo del cliente: el chofer se los cobra en el lugar.
- A cargo de la Prestadora: el chofer no cobra nada y se le facturan a ella.
- Uno y Uno: una parte la paga el cliente y la otra la prestadora. El chofer carga los del cliente y Operaciones los de la prestadora.
Si queda sin definir, el chofer no puede empezar el remito.`),
  f("p-programar", OFICINA, "Programar un servicio para otro día", "agendar futuro manana mas tarde fecha hora turno programado reserva",
    `Cargalo con Nuevo servicio y poné la fecha y la hora en que hay que hacerlo. En un particular, elegí Programar en vez de Ahora.
Queda en la pestaña Programados. Podés asignar el chofer y el móvil ahora o más adelante.`),
  f("p-tercerizar", OFICINA, "Mandar un servicio a un tercerizado", "tercero externo otra empresa logistica tercerizada enviar link whatsapp remito costo",
    `1. Al cargar el servicio, en Logística elegí Tercerizada. Si ya está cargado, tocá el estado, Reasignar, y elegí Tercerizado.
2. Elegí la localidad y el tercerizado.
3. Guardá.
4. En las acciones del servicio, tocá Enviar remito y Abrir WhatsApp: le llega un enlace para completarlo desde su teléfono.
Si no está en la lista, primero hay que darlo de alta en Configuración, y eso lo hace Administración.`),
  f("p-activado", OFICINA, "Marcar un servicio como activado", "no se hizo cliente cancelo falso flete no estaba se cobra igual activado por que km",
    `Se usa cuando el móvil salió pero el servicio no se hizo.
1. Tocá el estado en la fila y elegí Activado.
2. Indicá quién salió, los kilómetros y por qué se activó.
3. Confirmá.
Un activado siempre se factura. Si no corresponde cobrarlo, anulalo. Si fue un error, usá Revertir activado.`),
  f("p-remitos", OFICINA, "Qué hay en la pantalla Remitos", "buscar remito firmado pendiente borrador filtros estado chofer medio de pago ver pdf nuevo remito tildar",
    `En Servicios › Remitos están los remitos de los choferes.
- Buscador y Filtros: Estado, Período, Chofer, Tipo de servicio y Medio de pago. Con Limpiar se sacan todos.
- Cada fila muestra el servicio, el cliente, el vehículo, los peajes, lo cobrado en el lugar y el estado.
- Tocá un remito para verlo completo.
- Tildando varios aparecen Exportar, Descargar PDF y Quitar selección.
- Nuevo remito es para cargar uno a mano.`),
  f("p-remito-enviar", OFICINA, "Mandarle el remito al cliente o descargar el PDF", "enviar whatsapp compartir pdf bajar imprimir cliente copia comprobante",
    `1. En Servicios › Remitos, buscá el remito y abrilo.
2. Tocá Enviar al cliente, o Enviar por WhatsApp, para mandárselo. Para guardarlo, usá Descargar PDF.
Para bajar varios juntos, tildalos en la lista y tocá Descargar PDF.`),
  f("p-calidad", OFICINA, "Ver la calificación de los clientes y los cobros en el lugar", "calidad y cobros encuesta puntaje estrellas opinion cobrado no confirmado satisfaccion por chofer",
    `En Servicios › Remitos, abrí la pestaña Calidad y cobros y elegí el período. Muestra la calificación de los clientes, cuántos contestaron la encuesta, lo cobrado en el lugar, los cobros que falta confirmar y el resumen por chofer.`),
  f("p-documentos", OFICINA, "Ver la documentación y qué está por vencer", "vtv poliza seguro ruta cedula matafuegos licencia libreta vencido vencimiento papeles camion chofer documento",
    `Entrá a Camiones › Documentación. Elegí Camión o Chofer y después cuál.
Con Todos, Por vencer y Vencidos ves lo que hay que renovar. Tocá un documento para abrirlo.
Los del camión son VTV, póliza y comprobante de pago, RUTA, permisos especiales, cédulas, matafuegos y libreta de porte.`),
  f("p-historial", OFICINA, "Ver quién hizo un cambio: el Historial", "auditoria quien modifico borro anulo registro acciones usuario cuando cambios sistema",
    `Entrá a Historial, abajo en el menú. Cada renglón dice qué se hizo, sobre qué, quién y cuándo.
Podés filtrar por acción (Creación, Modificación, Anulación o Eliminación), por usuario y por fecha, o usar el buscador.
No es lo mismo que el Historial de servicios, que tiene los viajes terminados.`),
  f("p-grilla-leer", OFICINA, "Entender los colores y las notas de la Grilla", "grilla ver colores franco taller nota dos choferes cambio alerta significa mirar turnos semana quien trabaja hoy",
    `En Personal › Grilla, cada celda es un móvil en un día, con el chofer y el horario.
- Franco y Taller tienen su propio color.
- Puede haber dos choferes en una celda, cada uno con su horario.
- Cambió marca que se modificó, y la alerta, que hay algo para mirar.
- También se ve cuando alguien hizo una jornada que no estaba en la Grilla.
Con las flechas cambiás de mes y Hoy te trae al día actual. Ver notas muestra lo que se anotó.`),

  /* ── Operador ── */
  f("p-op-inicio", OPERADOR, "Qué muestra el Inicio del operador", "pantalla principal para resolver choferes en jornada gestion resumen hoy numeros tiempo asignar demorados",
    `- Hoy: los servicios del día, comparados con ayer o con la semana pasada a la misma hora.
- Para resolver: lo que está esperando, como servicios sin chofer, demorados, remitos para revisar o relevos por entregar. Cada renglón tiene su botón.
- Choferes en jornada: quién está activo y con qué móvil, y quién no inició. Desde ahí podés llamar.
- Cómo viene la gestión: los últimos 14 o 30 días, con el tiempo hasta asignar y los servicios demorados.
- También está el mapa y el botón Nuevo servicio.`),
  f("p-op-choferes", OPERADOR, "Ver qué choferes están trabajando", "quien esta disponible activo inactivo en jornada libre movil ahora llamar",
    `En Inicio, mirá el cuadro Choferes en jornada: separa Activos e Inactivos y muestra el móvil de cada uno.
Un chofer que no inició la jornada figura como inactivo aunque esté en la Grilla. Los turnos previstos están en Personal › Grilla.`),
  f("p-op-mantenimiento", OPERADOR, "Ver si un camión está en el taller", "mantenimiento service vencido estado movil arreglo consulta disponible",
    `Entrá a Camiones › Mantenimiento. Ahí ves cada móvil, si está en el taller y si tiene un service vencido o próximo. Con tu usuario se puede mirar; los arreglos los carga Administración.`),

  /* ── Administración: Resumen ── */
  f("p-ad-panel", ADMIN, "Qué hay en Resumen y para qué sirve cada pestaña", "panel inicio dashboard tendencia operaciones salud flota mantenimiento graficos indicadores numeros pantalla principal",
    `- Inicio: lo de hoy, los Pendientes actuales con su botón, el resumen del mes y las acciones rápidas.
- Resumen: cómo evoluciona la facturación, el mapa de servicios y el detalle por prestadora o por camión.
- Tendencia: los meses comparados y qué prestadoras crecen.
- Operaciones: km, servicios por jornada, combustible, costo por km y rendimiento.
- Salud de la flota: taller, service, documentos, incidentes y licencias.
- Mantenimiento: gasto, costo por km y disponibilidad.
Arriba elegís el período y los Filtros.`),
  f("p-ad-facturado", ADMIN, "Ver cuánto se facturó en el mes, por prestadora o por camión", "facturacion total grafico cuanto facture facturamos evolucion ticket promedio comparar meses crecimiento",
    `1. Entrá a Resumen y elegí el período.
2. En la pestaña Resumen está la evolución, por día, acumulada o por prestadora. Más abajo, el detalle cambia entre Prestadora y Camión.
3. En Tendencia comparás los meses por Facturado, Servicios o Ticket, en 6 meses, 1 año o Todo.
Yo no veo los importes: sólo te digo dónde están.`),

  /* ── Administración: Facturación ── */
  f("p-ad-facturacion", ADMIN, "Qué hay en la pantalla Facturación", "servicios peajes adicionales particulares pestanas facturado pendiente excluido filtros base tipo detalle importe",
    `En Facturación › Facturación están los servicios finalizados, para facturar.
- Pestañas: Servicios, Peajes, Adicionales y Particulares.
- Filtros: período, Prestadora, Base y Tipo.
- Tocá una fila para ver cómo se calculó el importe.
- Los tres puntos tienen Visualizar, Modificar, Revertir y Anular.
- Excel aparece al tildar servicios. En Peajes y Adicionales, cuando hay algo en la lista.
Las facturas ya hechas están en Facturación › Facturas.`),
  f("p-ad-facturar", ADMIN, "Hacer una factura", "facturar emitir crear factura prestadora comprobante numero punto de venta tipo a b c cobrar",
    `1. En Facturación › Facturación, elegí la prestadora y el período.
2. Tildá los servicios que van en la factura. Tienen que ser todos de la misma prestadora y la misma moneda.
3. Tocá Facturar.
4. Elegí el tipo de factura y completá el punto de venta, el número y la fecha de emisión.
5. Tocá Crear factura.
Queda en Facturación › Facturas, y ahí le adjuntás el PDF.`),
  f("p-ad-no-facturar", ADMIN, "No me aparece el botón Facturar o un servicio en Facturación", "falta servicio facturacion no esta no deja facturar una sola prestadora moneda boton excel no aparece",
    `- El servicio no está: tiene que estar finalizado. Revisá también el período, la prestadora y la base elegidos.
- No aparece Facturar: primero tildá los servicios.
- «Una sola prestadora» o «una sola moneda»: destildá los que no corresponden. Va una factura por prestadora.
- No aparece Excel: en la pestaña Servicios sale recién al tildar alguno.`),
  f("p-ad-importe-mal", ADMIN, "El importe de un servicio en Facturación está mal", "precio equivocado sin precio en cero tarifa km movida recargo corregir modificar calculo",
    `1. En Facturación › Facturación, tocá la fila y mirá cómo se calculó: km, movida, recargos y peajes.
2. Si está mal un dato del servicio, usá los tres puntos y Modificar.
3. Si está mal el precio, revisalo en Configuración › Tarifas con la prestadora y la base de ese servicio.
4. Si está mal cómo se cuentan los km, el radio o los peajes, mirá los Parámetros de facturación de la prestadora.
Si ya está facturado, primero hay que resolver la factura.`),
  f("p-ad-revertir-facturacion", ADMIN, "Qué diferencia hay entre Revertir y Anular en Facturación", "sacar servicio facturacion volver atras excluir tres puntos",
    `Las dos están en los tres puntos de la fila.
- Revertir lo saca de Facturación y lo deja finalizado en el Historial de servicios. Desde ahí lo podés reabrir para corregirlo.
- Anular lo saca de Facturación y lo deja anulado en el Historial: no se factura.
Las dos piden confirmar. Leé el cuadro antes de aceptar.`),
  f("p-ad-facturas", ADMIN, "Ver las facturas y adjuntarles el PDF", "facturas emitidas buscar comprobante reemplazar pdf descargar excel de una factura acreditada anulada",
    `En Facturación › Facturas filtrás por período y prestadora. En Acciones, cada factura tiene:
- Ver PDF, Adjuntar PDF o Reemplazar PDF.
- Descargar Excel, con sus servicios.
- Emitir Nota de Crédito y Anular.
Arriba, Exportar baja la lista en Excel o CSV y Columnas elige qué se ve.`),
  f("p-ad-nota-credito", ADMIN, "Anular una factura o hacer una nota de crédito", "factura mal hecha error numero equivocado credito nca ncb devolver",
    `En Facturación › Facturas, abrí las acciones de la factura:
- Emitir Nota de Crédito: es por el total. Completás punto de venta, número y fecha. La factura pasa a Acreditada y sus servicios siguen vinculados a ella.
- Anular: pide un motivo y devuelve los servicios a Facturación, para volver a facturarlos.
Ojo: Anular en AuxiliOS no anula el comprobante ante ARCA. Si ya se emitió, consultá con quien lleva la contabilidad.`),
  f("p-ad-particular-cobro", ADMIN, "Registrar el cobro de un particular que quedó pendiente", "saldo particular no pago cobrar despues medio de pago deuda cliente",
    `1. Buscá el servicio en Servicios › Servicios o en su Historial y tocá los tres puntos.
2. Elegí Registrar cobro, poné el importe y el medio de pago, y guardá.
Los particulares también tienen su pestaña en Facturación › Facturación, donde ves los que faltan.`),

  /* ── Administración: camiones ── */
  f("p-ad-combustible", ADMIN, "Qué hay en la pantalla Combustible", "gasto litros precio por litro rinde consumo alto sin ticket anuladas pestanas filtros por camion indicadores nafta gasoil",
    `- Filtros: Período, Camión, Chofer y Medio de pago.
- Arriba, los indicadores: gasto, litros, precio por litro y rinde.
- Por camión: tocá uno para ver sólo sus cargas.
- Pestañas: Todas, Para revisar, Sin ticket, Consumo alto y Anuladas.
- En cada carga podés ver o adjuntar el ticket, editarla o anularla.
- Registrar carga agrega una a mano y Exportar Excel baja lo filtrado.`),
  f("p-ad-registrar-carga", ADMIN, "Cargar combustible en nombre de un chofer", "registrar carga a mano nafta gasoil ticket agregar falta una carga adjuntar",
    `1. En Camiones › Combustible, tocá Registrar carga.
2. Elegí el camión.
3. Subí la foto del ticket y completá los litros, el importe, la fecha, el medio de pago y el kilometraje, que es el del tablero y no el del ticket.
4. Guardá.
Antes fijate que no esté cargada, para no repetirla.`),
  f("p-ad-mantenimiento", ADMIN, "Qué hay en la pantalla Mantenimiento", "service vencido taller alertas plan arreglos historial camion gastos disponibilidad tarjetas lista",
    `Tiene dos partes:
- Por camión: el estado de cada móvil. Filtrás por Todos, Con alertas, Vencidos, En taller o Sin plan, en tarjetas o en lista. Tocá uno para ver su ficha.
- Arreglos: todo lo que se hizo. Filtrás por fechas, camión, sistema y taller, y separás Pendientes, Para revisar, Services y Reparaciones.
Cargar arreglo agrega uno y Ver análisis te lleva a los gastos en Resumen.`),
  f("p-ad-planes", ADMIN, "Configurar los services y talleres", "plan de mantenimiento cada cuantos km aviso service vence taller nuevo sistema trabajo lista",
    `En Camiones › Mantenimiento, tocá Configuración. Ahí están los planes de service, los talleres y las listas de sistemas y trabajos que aparecen al cargar un arreglo.
Cada tipo de móvil tiene sus planes base, y un camión nuevo recibe los de su tipo. Con eso AuxiliOS avisa cuándo está próximo o vencido.`),
  f("p-ad-documento-subir", ADMIN, "Subir un documento de un camión o un chofer", "cargar vtv poliza seguro cedula licencia renovar vencimiento archivo foto pdf documentacion",
    `1. Entrá a Camiones › Documentación y elegí Camión o Chofer.
2. Tocá Subir documento.
3. Elegí el móvil o la persona y el tipo de documento.
4. Completá el número y el vencimiento, si los pide, y subí el archivo.
5. Tocá Guardar.`),
  f("p-ad-camion", ADMIN, "Agregar, editar o dar de baja un camión", "alta vehiculo movil nuevo patente interno vender baja reactivar importar csv tipo flota",
    `En Configuración › Operación › Camiones:
- Alta: tocá + Nuevo, completá patente, tipo y km inicial, y tocá Registrar camión. El interno, la marca, el modelo y el año son opcionales.
- Cambiar datos: Editar.
- Sacarlo de uso: Dar de baja. No se borra su historial y se puede Reactivar.
- Varios juntos: Importar CSV.
Ojo: no cambies el kilometraje desde ahí para arreglar una jornada; eso se corrige en la jornada.`),

  /* ── Administración: personal ── */
  f("p-ad-jornadas", ADMIN, "Qué hay en la pantalla Jornadas", "buscar jornada filtros estado abiertas cerradas alertas neumaticos incidentes rendicion anuladas detalle ordenar fotos odometro",
    `En Personal › Jornadas está una fila por jornada.
- Filtros: buscador, choferes, móviles, período y Estado, que también tiene alertas: abierta hace más de 12 horas, sin control de neumáticos, consumo alto, con incidentes o con faltante de rendición.
- Tocá una fila para ver las fotos del odómetro, los servicios, el combustible, los incidentes y la rendición.
- Adentro están Editar, Cerrar, Reabrir y Anular jornada, y su Historial.
- Jornadas anuladas permite restaurar una.
- Exportar baja la lista, con las columnas que elijas.`),
  f("p-ad-exportar-jornadas", ADMIN, "Exportar las jornadas", "bajar excel csv planilla km horas chofer descargar columnas listado jornadas",
    `1. Entrá a Personal › Jornadas.
2. Elegí el período y, si querés, los choferes, los móviles o el estado.
3. Tocá Exportar y elegí Excel o CSV.
4. Marcá las columnas. Con las flechas cambiás el orden.
5. Tocá Descargar.
Sale lo que está filtrado en la pantalla.`),
  f("p-ad-rendicion", ADMIN, "Registrar el efectivo que rindió un chofer", "rendicion plata entrego faltante gastos presentado aprobar dinero caja",
    `1. En Personal › Sueldos, abrí la liquidación del chofer.
2. Tocá Rendiciones y datos.
3. Compará lo cobrado y los gastos, y cargá el efectivo que presentó. Si no entregó nada, va 0.
4. Guardá.
Lo que falte aparece como descuento por rendición. También ves la rendición de cada día dentro de la jornada, en Personal › Jornadas.`),
  f("p-ad-sueldos", ADMIN, "Qué hay en la pantalla Sueldos", "liquidaciones comisiones esquemas historial pestanas estados calculado revision aprobado pagado mes recibo",
    `- Liquidaciones del mes: con las flechas cambiás el mes. Cada una pasa por Calculado, En revisión, Aprobado y Pagado. Ahí están Recalcular, Excel del mes, Planilla PDF, Aprobar y Pagar.
- Comisiones: qué ventas o servicios dan comisión y cuánto.
- Esquemas de pago: cómo cobra cada chofer.
- Historial: lo ya liquidado, por año, chofer y estado.
Al abrir una liquidación podés bajar el Recibo PDF.`),
  f("p-ad-ver-sueldo", ADMIN, "Ver el sueldo o la tarifa de un chofer", "cuanto cobra gana chofer sueldos ver mirar tarifa choferes valor por servicio por km comision diciembre mes recibo",
    `Está todo en Personal › Sueldos:
- Cuánto cobra en un mes: en Liquidaciones del mes elegí el mes con las flechas y abrí la del chofer. Ves los servicios, las comisiones, los descuentos y el total, y podés bajar el Recibo PDF.
- Su tarifa, o sea el sueldo fijo y lo que cobra por servicio y por km: en Esquemas de pago, tocá Editar en el chofer.
- Los meses anteriores: en Historial, por año y chofer.
Las tarifas que se les cobran a las prestadoras son otra cosa: están en Configuración › Tarifas.`),
  f("p-ad-esquema", ADMIN, "Definir cómo cobra un chofer", "esquema de pago sueldo fijo por servicio por km cbu alias cambiar varios aumento no se liquida sin esquema",
    `1. En Personal › Sueldos, abrí Esquemas de pago.
2. Tocá Editar en el chofer.
3. Elegí el tipo: Fija, Fija + servicios o Por servicios y km, y completá los valores.
4. Si querés, cargá CBU o alias para el Excel del mes.
5. Tocá Guardar esquema.
Para varios juntos, tildalos y usá Aplicar cambios: sólo cambia lo que toques.
Un chofer sin esquema no se liquida. Después de cambiarlo, recalculá el mes.`),
  f("p-ad-comision", ADMIN, "Crear una comisión", "comisiones venta adicional porcentaje importe fijo captacion particular nueva premio",
    `1. En Personal › Sueldos, abrí Comisiones y tocá + Nueva comisión.
2. Poné el nombre y el concepto de venta.
3. Elegí el origen: venta o adicional del remito, servicio principal facturado, o particular que consiguió el chofer.
4. Elegí porcentaje o importe fijo, y el valor.
5. Dejala activa y tocá Guardar comisión.`),
  f("p-ad-novedades", ADMIN, "Cargar un adelanto, un bono o un descuento", "vale viatico horas extra novedad sumar restar sueldo liquidacion premio",
    `1. En Personal › Sueldos, elegí el mes y abrí la liquidación del chofer.
2. Tocá + Agregar novedad.
3. Elegí el tipo: Bono, Horas extra, Viático, Adelanto, Vale o Descuento.
4. Poné el importe y guardá.
Si el recibo ya está aprobado, primero tocá Reabrir. No lo hagas en uno ya pagado: borra el pago registrado.`),
  f("p-ad-grilla-corregir", ADMIN, "Cambiar un turno o dejar una nota en la Grilla", "editar celda reemplazo segundo chofer horario nota borrar vaciar franco modificar un dia",
    `En Personal › Grilla, tocá la celda del móvil y el día. Ahí cambiás el chofer y el horario, sumás un 2.º chofer o escribís una Nota, y tocás Guardar. Vaciar borra esa celda.
Las notas las ven también los operadores.
Vaciar semana y Vaciar mes, dentro de Cargar grilla, borran todo ese período.`),

  /* ── Administración: configuración ── */
  f("p-ad-tarifa", ADMIN, "Cambiar o programar una tarifa", "precio aumento prestadora vigente desde valor movida km asfalto ripio programar futuro cancelar excepcion base masiva actualizar precios",
    `1. En Configuración › Prestadoras y tarifas › Tarifas, elegí la prestadora.
2. Tocá Editar precio en el servicio.
3. Cargá la movida y los km de asfalto y ripio.
4. En «Vigente desde» poné hoy, o una fecha futura para programarlo. No acepta fechas pasadas.
5. Tocá Guardar precio.
Para cambiar varios está la edición masiva. Si una base cobra distinto, se carga como excepción. Un precio programado se puede cancelar antes de que empiece.
Ojo: el precio nuevo vale para los servicios desde esa fecha, no para los anteriores.`),
  f("p-ad-prestadora", ADMIN, "Agregar o configurar una prestadora", "nueva empresa alta cliente contacto inactivar parametros facturacion radio movida recargo noche kilometros servicios habilitados",
    `1. En Configuración › Prestadoras y tarifas › Prestadoras, tocá Nueva prestadora y cargá la razón social y los contactos.
2. Al abrirla, completá los Servicios habilitados y los Parámetros de facturación: desde cuándo rigen, bases, qué recorrido se cobra, peajes, radio y recargos.
3. Cargale los precios en Tarifas.
Pendientes de configuración te muestra lo que falta. Para dejar de usarla, pasala a Inactivo.`),
  f("p-ad-peajes", ADMIN, "Agregar un peaje o cambiarle el precio", "peajes importe actualizar cabina nuevo aumento archivar direccion",
    `1. En Configuración › Catálogos › Peajes, tocá Editar en el que corresponda, o cargá uno nuevo.
2. Completá el nombre, la dirección, eligiéndola de las sugerencias, y el importe.
3. Tocá Guardar peaje.
Se guarda el historial de precios. Los que ya no se usan se archivan.`),
  f("p-ad-catalogos", ADMIN, "Crear una base, un tipo de servicio o un tipo de tarifa", "base geografica nueva catalogo tipos concepto adicional agregar",
    `Están en Configuración › Catálogos:
- Bases geográficas: tocá Nueva base. De ahí salen los km de los servicios.
- Tipos de servicio: el catálogo de trabajos y ventas.
- Tipos de tarifa: las maneras de cobrar.
Un tipo de servicio nuevo se usa recién cuando lo habilitás en la prestadora, en Servicios habilitados, y le cargás el precio.`),
  f("p-ad-tercerizado", ADMIN, "Dar de alta un tercerizado y liquidarle", "tercero externo proveedor pagar liquidacion mensual borrador aprobada pagada costo servicios",
    `En Configuración › Prestadoras y tarifas › Tercerizados:
- Alta: completá identificación, contacto y pago, y tocá Crear tercerizado.
- Liquidar: abrí su ficha, pestaña Liquidaciones, y elegí el mes. Marcá los servicios y armá el borrador. Después se aprueba y se registra el pago.
Aparecen los servicios finalizados del mes que ya tienen cargado lo que se le paga. Una vez aprobada no se pueden sacar servicios, salvo que la vuelvas a borrador.`),
  f("p-ad-campos", ADMIN, "Elegir qué datos son obligatorios al cargar un servicio", "campos obligatorio opcional oculto formulario operador chofer configurar servicios demora",
    `1. Entrá a Configuración › Operación › Servicios.
2. En cada campo elegí Obligatorio, Opcional u Oculto, por separado para el operador y para el chofer.
3. Tocá Guardar cambios.
En «Al terminar el servicio» se define qué se pide al cierre.`),
  f("p-ad-empresa", ADMIN, "Cambiar los datos de la empresa y la firma de los remitos", "razon social cuit logo firma imprimir pdf ejemplo membrete",
    `1. Entrá a Configuración › Empresa y documentos › Datos de empresa y firma.
2. Completá la razón social y el CUIT.
3. Firmá en la pantalla o subí una imagen, y elegí si se imprime.
4. Mirá el PDF de ejemplo y tocá Guardar configuración.`),
  f("p-ad-mi-cuenta", ADMIN, "Cambiar tu contraseña o tus datos", "mi cuenta clave nueva perfil usuario propio",
    `Entrá a Configuración › Usuarios y permisos › Mi cuenta. Ahí cambiás tus datos y tu contraseña. Tiene que tener 12 caracteres como mínimo, con letras y números.
Para ayudar a otra persona con su acceso, usá Personal / Choferes.`),

  /* ── Todos ── */
  f("p-bot", TODOS, "Qué puede hacer este asistente", "bot ayuda quien sos que sabes hacer inteligencia artificial preguntar ves mis datos",
    `Te explico cómo usar AuxiliOS en tu trabajo: dónde está cada cosa, qué hacer cuando algo falla y qué significa un mensaje.
No veo tus servicios, jornadas ni importes, y no puedo cambiar nada por vos. Contame qué querés hacer o copiame el mensaje que te aparece.`),
];

// Pantalla que está mirando la persona → su ficha. Los nombres son los de la app (screen-…); cualquier otro se ignora.
const DONDE = {
  chofer: { dashboard: ["el Panel", "p-ch-panel"], registro: ["Km", "p-ch-km"], camion: ["Camión", "p-ch-camion"], documentos: ["Docs", "p-ch-documentos"], remitos: ["Servicios", "p-ch-servicios"], grilla: ["Grilla", "p-ch-grilla"], yo: ["Mi cuenta", "p-ch-cuenta"] },
  operador: { dashboard: ["Inicio", "p-op-inicio"], operaciones: ["Servicios › Servicios", "p-servicios"], remitos: ["Servicios › Remitos", "p-remitos"], mantenimiento: ["Camiones › Mantenimiento", "p-op-mantenimiento"], documentos: ["Camiones › Documentación", "p-documentos"], grilla: ["Personal › Grilla", "p-grilla-leer"], "historial-sistema": ["Historial", "p-historial"] },
  administracion: { dashboard: ["Resumen", "p-ad-panel"], operaciones: ["Servicios › Servicios", "p-servicios"], remitos: ["Servicios › Remitos", "p-remitos"], facturacion: ["Facturación › Facturación", "p-ad-facturacion"], facturas: ["Facturación › Facturas", "p-ad-facturas"], mantenimiento: ["Camiones › Mantenimiento", "p-ad-mantenimiento"], combustible: ["Camiones › Combustible", "p-ad-combustible"], documentos: ["Camiones › Documentación", "p-documentos"], "jornadas-admin": ["Personal › Jornadas", "p-ad-jornadas"], sueldos: ["Personal › Sueldos", "p-ad-sueldos"], grilla: ["Personal › Grilla", "ad-grilla"], "historial-sistema": ["Historial", "p-historial"], configuracion: ["Configuración", "ad-configuracion"], empresas: ["Configuración › Prestadoras", "p-ad-prestadora"], "config-tariff-matrix": ["Configuración › Tarifas", "p-ad-tarifa"], peajes: ["Configuración › Peajes", "p-ad-peajes"], "bases-geograficas": ["Configuración › Bases geográficas", "p-ad-catalogos"], "config-service-types": ["Configuración › Tipos de servicio", "p-ad-catalogos"], "config-tariff-types": ["Configuración › Tipos de tarifa", "p-ad-catalogos"], "config-services": ["Configuración › Servicios", "p-ad-campos"] },
};
/** { nombre, ficha } de la pantalla, o null si no es una de ese rol. */
export const pantallaDe = (id, rol) => { const l = DONDE[rol]; return typeof id === "string" && l && Object.hasOwn(l, id) ? { nombre: l[id][0], ficha: l[id][1] } : null; };
