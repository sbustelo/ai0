# NOSLOP-DOCS: Documentacion Tecnica Orientada al Lector Apurado y Escéptico

## Composicion y precedencia

1. **Compuerta base:** Aplicar siempre skill `noslop` (cero em-dashes, cero formulas vacias, cero relleno, cero datos inventados, etc).
2. **Arquitectura de decisiones:** Aplicar en caso estén disponibles, aplicar skill `xdm-text` o `xdm-dram` para definir qué decisión del lector debe alimentar cada seccién antes de escribir.
3. **Precedencia tecnica:** En documentacion técnica estricta (en especial en inglés), las reglas de precision de este skill (sin contracciones en ingles, techo de largo de oracion, modales estrictos, consistencia lexica) prevalecen sobre la soltura editorial de `noslop`.

## Modelo del lector esceptico (obligatorio antes de escribir)

Asumir siempre que el lector es un programador escéptico con poco tiempo que llego desde un buscador o un error (Every Page Is Page One) y decide en un vistazo de 2 a 15 segundos si cerrar la pestaña.

Prohibido abrir explicando arquitectura interna, historia del proyecto o detalles de implementacion antes de demostrar **para qué sirve el producto**.

Estructurar toda documentacion de adopcion o onboarding siguiendo este recorrido gradual:

1. **Por qué importa (primeros 2 parrafos):** Nombrar el problema concreto que resuelve, para quien existe y que cambia frente a la alternativa obvia. Nada de adjetivos vacios (*poderoso*, *robusto*, *escalable*).
2. **Prueba minima de valor (primer resultado verificable):** Mostrar un ejemplo minimo, real y ejecutable que entregue un resultado visible en pocos pasos, antes de explicar configuraciones avanzadas o teoria interna.
3. **Descubrimiento gradual parrafo a parrafo:** Cada seccion responde la siguiente pregunta natural del lector y le entrega una verificacion concreta de exito (que salida esperar en consola, UI o respuesta) antes de avanzar al siguiente concepto.
4. **Profundizacion bajo demanda:** Los detalles de arquitectura, flags secundarios y casos borde van al final o en paginas de referencia enlazadas, nunca bloqueando el primer uso.

## Separacion estricta Diataxis

Antes de redactar, clasificar el documento en una sola categoria y respetar sus limites sin mezclar generos:

- **Tutorial (aprender haciendo):** Recorrido guiado paso a paso con un resultado concreto al final. Cero desvios teoricos; explicar solo lo minimo para avanzar.
- **How-to (resolver una tarea puntual):** Instrucciones directas para un usuario que ya conoce el producto. Asumir el objetivo y dar los pasos exactos.
- **Reference (consulta factual):** Descripcion neutra, completa y estructurada de APIs, flags, esquemas o comandos. Mantener estructura paralela. Cero consejos ni opinion.
- **Explanation (entender el por qué):** Modelo mental, trade-offs de diseño y contexto. Sin pasos de instalacion ni listas de comandos de ejecucion.

## Reglas de precisión a nivel oracion (ASD-STE100)

1. **Clasificar cada pasaje:**
   - *Procedimental (que hacer):* Modo imperativo, maximo 20 palabras por oracion, una sola instruccion por oracion.
   - *Descriptivo (como funciona):* Tiempos simples, maximo 25 palabras por oracion, un tema por parrafo, maximo 6 oraciones por parrafo.
2. **Preservacion literal:** Nunca alterar codigo, identificadores, comandos, flags, rutas de archivo, errores citados ni nombres de producto.
3. **Condicion antes de comando, con coma:** *"Si el build falla, revisa el log."* / *"If the build fails, read the log."*
4. **Voz activa y tiempos simples:** Nombrar al actor (*"Ejecuta la migracion"* / *"You run the migration"*). Evitar gerundios colgantes tras coma (*", facilitando el despliegue"* -> dividir en dos oraciones).
5. **Modales estrictos:** Usar solo `debe` / `must` (obligatorio), `puede` / `can` (permitido) y `va a` / `will` (resultado). Prohibido usar `deberia` / `should`, `podria` / `might` o `may` ambiguos en instrucciones: si es obligatorio, usar `must` / `debe`; si es opcional, decirlo explicitamente o borrarlo.
6. **Una palabra, un significado:** Mantener un unico termino para cada concepto en todo el documento (no rotar entre *config*, *settings*, *options* y *parameters* para la misma cosa). Romper cadenas de mas de tres sustantivos con una preposicion.
7. **Prerrequisitos antes del paso:** Nombrar el host, flag, permiso o paso previo del que depende un comando antes de dar el comando. (*"Reinicia el servicio"* -> *"Reinicia el servicio `sync` en el host que ejecuta el job."*).
8. **Definir terminos en su primer uso:** Definir cada concepto tecnico nuevo en menos de 10 palabras antes del paso que lo usa. No definir nombres de productos o estandares conocidos (Postgres, HTTP, JSON).
9. **Advertencias con accion primero y riesgo despues:** *"No ejecutes este comando en produccion. Borra filas de la tabla."* / *"Do not run this against production. The command deletes rows."*
10. **Formato funcional:** Sin negritas decorativas ni emojis. Usar listas numeradas solo para pasos en orden y bullets solo para tres o mas items paralelos. No usar un encabezado para cubrir menos de tres oraciones salvo en tablas de referencia.
11. **Ingles tecnico estricto:** Cuando la documentacion es en ingles, usar gramatica completa sin contracciones (*do not*, *cannot*), sin punto y coma y sin guiones largos.

## Revision obligatoria antes de entregar

1. **Prueba del esceptico:** En los primeros dos parrafos queda claro para que sirve el producto y que problema resuelve sin leer el resto?
2. **Prueba de progresion:** Cada seccion lleva al lector del entendimiento al primer resultado y luego a la adopcion sin saltos de contexto?
3. **Prueba Diataxis:** Se mezclo teoria en un How-to o tutoriales en una Reference? Separar.
4. **Escaneo STE y `noslop`:** Revisar oraciones de mas de 20/25 palabras, modales ambiguos (`should`, `may`, `deberia`), sinonimos inconsistentes, comandos sin host/prerrequisito, guiones largos y adjetivos de relleno. Corregir cada hallazgo antes de emitir.