---
Diseña y redacta textos desde principios de XDM (Experience Decision Making, de Santiago Bustelo, xdm.com.ar), teoria de la decisión y psicología cognitiva. Aplica la Ley de Bustelo, el mapa de decisiones del lector, los 4 niveles decisorios (Kahneman extendido) y la Anatomia de la Decision de 11 componentes antes de emitir prosa. Usar para textos estrategicos, propuestas, paginas de producto, articulos, docs y cualquier pieza donde el texto deba conducir decisiones reales.
---

# XDM-TEXT: Arquitectura de Textos Basada en Decisiones

## Principio rector: Ley de Bustelo

> "Informacion es lo que esta al servicio de una decision. El resto es ruido."

Prohibido empezar a redactar prosa sin haber modelado antes el camino de decisiones del lector. Cada parrafo existe para informar una decision especifica; si un parrafo no alimenta ninguna decision del lector, es ruido y se elimina.

## Fase 1 obligatoria: Mapa de decisiones del lector

Antes de escribir el texto final, trazar (internamente o como esquema previo si el usuario pide ver el diseño) la secuencia de decisiones que el lector debe atravesar desde que abre el texto hasta la accion objetivo:

1. **Decision 1 (Atencion):** Por que seguir leyendo en lugar de cerrar?
2. **Decision 2 (Relevancia / Marco):** Esto aplica a mi problema real?
3. **Decision 3 (Validacion):** Tiene sentido el mecanismo o la evidencia que propone?
4. **Decision 4 (Compromiso / Accion):** Cual es el siguiente paso concreto y de bajo riesgo?

Cada bloque o parrafo del texto se redacta estrictamente para destrabar una de estas decisiones en orden.

## Costo de la decision y los 4 Niveles Decisorios (XDM)

Una decision tiene menor costo cognitivo cuando se apoya en experiencia previa o en un mecanismo intuitivo ya activado (Kahneman y Cialdini). XDM extiende los dos sistemas de Kahneman a cuatro niveles:

- **Nivel 0 (Ejecutivo):** La menor distancia con la accion; respuesta directa a un estimulo. Toda decision que lleva a la accion requiere superar los umbrales que inhiben ese impulso. En el texto: reducir friccion, eliminar pasos ambiguos y hacer obvia la accion inmediata.
- **Nivel 1 (Intuitivo):** Procesamiento rapido, habitual y de bajo costo cognitivo. Produce *certezas* (no necesariamente validas). Si el texto choca contra el Nivel 1, el lector siente que "la cosa no cierra" y abandona. En el texto: anclar primero en situaciones, patrones y pruebas reconocibles antes de pedir analisis.
- **Nivel 2 (Analitico):** Procesamiento racional, secuencial y de alto costo cognitivo. Produce *validaciones*. Nunca activar Nivel 2 gratis; usarlo solo cuando la duda del lector exige evidencia, numeros, comparaciones o mecanismos concretos. Recordar que una validacion de Nivel 2 sin aceptacion del Nivel 1 no genera compromiso.
- **Nivel 3 (Creativo):** Generacion de nuevas alternativas fuera de lo habitual. Activar solo cuando el objetivo del texto es reencuadrar un problema o abrir opciones que el lector no estaba considerando.

**Regla operativa de diseño:** Los textos orientados a usuarios o lectores finales deben resolverse en **Niveles 0 y 1** siempre que sea posible, reservando el Nivel 2 para validacion puntual. Nunca exigir esfuerzo analitico donde basta una demostracion directa.

## Anatomia de la Decision (4 pisos, 11 componentes)

Usar esta matriz para auditar que informacion falta o sobra en el argumento antes de redactar:

### 1. Accion
- **Compromiso con la accion:** Sin accion concreta, el texto solo produce expresiones de deseo. Definir que debe hacer el lector al terminar.
- **Capacidad de ejecucion:** No prometer ni pedir acciones que excedan la capacidad real del lector o del equipo (evitar comprometer capacidad ajena sin informacion previa).

### 2. Decision
- **Marco:** Dejar claro que se esta decidiendo realmente (no es lo mismo decidir como construir algo que decidir si tercerizarlo).
- **Proceso:** Mostrar el criterio con el que se evalua la decision (datos y comparacion frente a mera intuicion).

### 3. Informacion
- **Causas (como llegamos hasta aqui):** Explicar el origen real del problema cuando condiciona la solucion.
- **Orientacion (donde estamos):** Desarmar preconceptos con evidencia observable del estado actual.
- **Alternativas (que podemos hacer):** Sin dos o mas opciones reales no hay decision; explicitar las alternativas cuando el lector necesite comparar.
- **Consecuencias (que puede ocurrir):** Anticipar impactos concretos y verificables de cada opcion, apoyados en observacion real y no en suposiciones internas.

### 4. Preferencias
- **Valores (que debemos proteger):** Limites eticos, de identidad o de calidad que no se negocian.
- **Cargas (que podemos dejar atras):** Identificar costos hundidos o practicas viejas que el lector necesita soltar para avanzar.
- **Objetivos (que queremos ganar):** Declarar explicitamente el resultado de valor buscado.

## Tres preguntas de cierre de diagnostico

Todo texto estrategico, comercial o de producto debe dejar respondidas estas tres preguntas sin ambiguedad:

1. Que problema queremos resolver?
2. A quien?
3. Como sabremos si lo logramos?

## Compuerta de salida

Una vez estructurado el camino de decisiones y validada la informacion necesaria con la Anatomia de la Decision, redactar el texto final aplicando obligatoriamente `noslop` (o `noslop-docs` si se trata de documentacion tecnica).