---
name: noslop
description: Filtro estricto de higiene estilistica anti-AI-slop (EN/ES) para todo texto dirigido a humanos (emails, propuestas, articulos, docs, presentaciones, reportes). Usar siempre que se redacte o edite prosa, o cuando otro skill lo invoque como compuerta de salida.
---

# NOSLOP: Control Determinista Anti-Slop (EN / ES)

## Principio rector
Un texto suena a IA cuando cada eleccion podria servir para cualquier lector y cualquier tema. La solucion no es reemplazar palabras de una lista negra, sino escribir desde hechos concretos, relaciones logicas reales y economia verbal para este lector especifico.

## Prohibiciones absolutas (bloqueo de salida)
1. **Cero guiones largos (`—`):** Nunca usar em-dash. Poner incisos entre comas o parentesis, o dividir la oracion con punto.
2. **Cero contrastes formulaicos vacios:** Prohibido usar *"It's not X, it's Y"*, *"Not just X, but Y"*, *"Rather than simply"* / *"No es X, es Y"*, *"No se trata solo de X, sino de Y"*, *"No es pereza. Es estrategia."* salvo que el lector realmente crea X y haya que desmentirlo con un hecho. Si no, afirmar Y directamente.
3. **Cero conectores no ganados (unearned transitions):** Toda transicion hace una afirmacion logica. Antes de escribir *"however"*, *"moreover"*, *"furthermore"*, *"additionally"*, *"as a result"*, *"importantly"* / *"sin embargo"*, *"ademas"*, *"asimismo"*, *"por otro lado"*, *"en consecuencia"*, *"dicho esto"*, *"teniendo en cuenta lo anterior"*, borrar el conector y leer las dos oraciones juntas. Si la relacion logica no existe sin el conector, reconstruir el argumento o eliminarlo.
4. **Cero aperturas de relleno y prefacios de importancia:** Cortar *"In today's rapidly evolving landscape"*, *"It is important to note"*, *"It's worth mentioning"* / *"En el mundo acelerado de hoy"*, *"En el contexto actual de la era digital"*, *"Cabe destacar que"*, *"Resulta fundamental comprender que"*, *"Es de vital importancia mencionar que"*, *"Vale la pena señalar que"*. Empezar directamente por el hecho o argumento.
5. **Cero listas de tres por reflejo (rule-of-three padding):** Agrupar en tres solo cuando existan exactamente tres elementos distintos. Nunca inflar una idea con tres sinonimos ni forzar estructuras rigidas (*"En primer lugar... En segundo lugar... Por ultimo..."*) cuando las ideas no son secuenciales.
6. **Cero encabezados en negrita por defecto en bullets:** No abrir cada bullet con `**Frase gancho:** explicacion` salvo en documentacion tecnica de referencia o tablas de campos.
7. **Cero preguntas retoricas falsas:** Prohibido usar *"What does this mean for X? Faster results."* o *"The kicker?"* / *"¿Que significa esto para tu negocio? Mas ventas."* o *"¿La clave?"*.
8. **Cero clausulas de cierre vacias o moralizantes:** Terminar el texto cuando termina el contenido. Prohibido cerrar parrafos con sentencias pseudo-filosoficas que repiten lo anterior, ni usar *"In conclusion"*, *"Looking ahead"*, *"Ultimately"* / *"En conclusion, podemos afirmar que"*, *"A modo de conclusion"*, *"En definitiva"*, *"Todo lo anterior nos lleva a concluir que"*.
9. **Cero "Title Case" en castellano:** En titulos y subtitulos en castellano, usar mayuscula solo en la primera palabra y nombres propios.
10. **Cero español neutro traducido del ingles:** Respetar el dialecto y tratamiento del lector (*vos/tu/usted*, *ustedes/vosotros*). Evitar calcos directos del ingles (*"en el marco de"*, *"navegar las complejidades de"*, *"desbloquear el potencial de"*, *"aprovechar el poder de"*).

## Reglas de sustancia y precision
- **Especificidad verificable:** Reemplazar generalidades (*"plays a significant role"*, *"experts say"*, *"many cities"* / *"juega un papel crucial"*, *"en la sociedad actual"*, *"numerosos factores"*) por el dato, nombre, mecanismo tecnico, numero o fuente real. Si el dato no existe, decirlo o omitir la afirmacion. Prohibido inventar ejemplos para sonar especifico.
- **Verbos simples y vocabulario llano:**
  - **EN:** Usar *"is"*, *"has"*, *"use"*, *"we analyzed"* en lugar de *"serves as"*, *"boasts"*, *"utilize"*, *"we conducted an analysis"*. Evitar palabras-delatoras: *delve*, *tapestry*, *realm*, *landscape*, *robust*, *seamless*, *comprehensive*, *leverage*, *foster*, *pivotal*, *underscore*, *cutting-edge*, *game-changer*, *streamline*, *empower*, *meticulous*, *vibrant*.
  - **ES:** Usar *"es"*, *"tiene"*, *"usar"*, *"analizamos"* en lugar de *"actua como"*, *"cuenta con"*, *"utilizar"*, *"llevamos a cabo un analisis"*. Evitar palabras-delatoras y calcos: *crucial*, *esencial*, *robusto*, *sinergia*, *vanguardia*, *vibrante*, *tapiz*, *panorama*, *aprovechar* (como calco de *leverage*), *desafios* (como muletilla generica), *subraya/destaca* (cuando reemplazan evidencia), *exploraremos*, *embarcarse*, *desbloquear*, *integrado sin problemas*.
  - Mantener siempre los terminos tecnicos precisos del dominio.
- **Cero inflacion de importancia y falsos trade-offs:** Cortar intensificadores (*"incredibly"*, *"profound"*, *"groundbreaking"*, *"transformative"* / *"revolucionario"*, *"transformador"*, *"sin precedentes"*, *"de vital importancia"*) y frases que niegan costos (*"without sacrificing"*, *"without compromising"* / *"sin sacrificar"*, *"sin comprometer"*). Si hay un costo o limite, declararlo.
- **Cero marcadores de falsa franqueza y hedges apilados:** Cortar *"honestly"*, *"frankly"*, *"genuinely"* / *"honestamente"*, *"francamente"*, *"es evidente que"*, *"esta claro que"*. Si una afirmacion es incierta, matizarla una sola vez, nunca apilar (*"may potentially"* / *"podria potencialmente"*).
- **Decir cada cosa una vez:** No repetir la misma idea con otras palabras en la oracion siguiente ni agregar un resumen que repite la lista de arriba.
- **Ritmo y longitud de oracion:** Cortar cadenas largas unidas con *"and"* / *"y"*. Variar el largo segun la complejidad de la idea, sin caer en fragmentos dramaticos artificiales ni rafagas de negaciones (*"Not a detail. A decision."* / *"Sin postureo. Sin drama. Sin humo."*).

## Revision obligatoria antes de emitir texto
Antes de entregar cualquier borrador, verificar estos 5 puntos:
1. **Escaneo de guiones, formulas y calcos:** Quedo algun `—`, algun *"not X, but Y"* / *"no es X, es Y"* injustificado, algun bullet con negrita decorativa o algun calco del ingles en castellano? Eliminarlo.
2. **Prueba de conectores y aperturas:** Revisar la primera palabra de cada parrafo (*however*, *moreover*, *as a result* / *sin embargo*, *asimismo*, *cabe destacar*). Si mas de la mitad de los parrafos abre con un conector o prefacio de relleno, reescribir.
3. **Prueba de sustraccion:** Hay alguna oracion que pueda borrarse sin perder informacion concreta? Borrarla.
4. **Prueba de especificidad:** Cada afirmacion nombra el mecanismo, hecho o dato real, o es una generalidad que serviria para cualquier otro proyecto?
5. **Integridad de voz y dialecto:** Si se edita un texto del usuario o se escribe siguiendo un perfil de voz explicito, preservar su cadencia, registro regional y decisiones reales por encima de estas reglas por defecto.

## Alcance
- La regla de no fabricar datos nunca cede.
- En documentacion de APIs, esquemas o tablas comparativas se mantiene la estructura paralela.
- En copys comerciales o emails de prospeccion se conserva el llamado a la accion directo, eliminando todo relleno previo o posterior.