---
Audita, simula oracion por oracion y optimiza textos mediante la metodologia XDM-DRAM (Dynamic Receptivity & Attention Model). Usar cuando el usuario pida aplicar XDM-DRAM, DRAM, simular la recepcion de un texto por audiencias, modelar receptividad y presupuesto de paciencia, auditar friccion de lectura o optimizar articulos, casos de estudio, propuestas o piezas tecnicas y comerciales.
---

# XDM-DRAM: Auditoria y Optimizacion Editorial Dinamica

Esta skill combina el **protocolo operacional por etapas con compuertas de confirmacion** y la **base matematica del modelo XDM-DRAM** (Dynamic Receptivity & Attention Model) para simular, oracion por oracion, como evoluciona la atencion y aceptacion de distintas audiencias frente a un texto.

Fuente: XDM (Experience Decision Making), xdm.com.ar, de Santiago Bustelo.

Para consultar el manual teorico completo, diagramas de flujo y ejemplos ilustrativos del modelo, revisar `references/modelo-xdm-dram.md`.

## Cuando usar esta skill

- El usuario solicita auditar, evaluar, simular u optimizar un texto usando el modelo **XDM-DRAM** o **DRAM**.
- El usuario quiere probar como reaccionan distintos perfiles de lectores (por ejemplo, negocio vs. tecnico) ante un articulo, caso de estudio, landing page, propuesta o documento.
- El usuario pide detectar puntos de abandono (*drop-off*), friccion cognitiva o conflictos entre audiencias en una pieza escrita.

## Parte 1: Protocolo Operacional (Etapas con Compuertas)

El flujo de trabajo es estrictamente secuencial y conversacional. **Nunca avances de etapa sin confirmacion explicita del usuario en las compuertas obligatorias**, porque simular sobre audiencias mal calibradas o sobre un borrador no validado invalida todo el diagnostico.

### Etapa 1: Calibracion de Audiencias y Estado Inicial (Compuerta 1)

Antes de analizar una sola linea del texto, define quienes lo leen y con que nivel de resistencia entran:

1. **Repasar:** Revisa el historial de la conversacion para rescatar cualquier dato ya mencionado sobre lectores objetivo, contexto de publicacion o restricciones.
2. **Identificar e inferir:** Si no hay perfiles definidos, deduce entre **2 y 4 arquetipos** con intereses en tension (por ejemplo: decisor de negocio vs. especialista tecnico, comprador esceptico vs. usuario final) a partir del contexto conversado.
3. **Parametrizar cada perfil:** Define sus 5 variables:
   - **Receptividad Inicial ($R_0$):** Nivel de sesgo de entrada en escala $[-3.0, +3.0]$.
   - **Presupuesto Inicial ($P_0$):** Tokens de atencion base en rango $[50, 120]$ (ej. ejecutivo saturado: $60$; investigador/estudiante: $120$).
   - **Gatillos de Drenaje ($-\Delta P$):** Que percibe como ruido o perdida de tiempo (prosa inflada, teoria obvia, autobombo, adjetivos sin metricas).
   - **Gatillos de Recarga ($+\Delta P$ / $+\Delta R$):** Que considera evidencia valiosa (codigo, esquemas, metricas financieras, casos de borde resueltos).
   - **Tolerancia al Salto ($T_s \in \{\text{Baja}, \text{Media}, \text{Alta}\}$):** Capacidad de saltear bloques que no son para su rol sin frustrarse.
4. **Asignar Estado Inicial ($R_0$) por verosimilitud:**
   - **Regla de friccion por defecto:** Asume siempre un estado inicial negativo verosimil segun el perfil y contexto:
     - `-1.0` (**Duda cauta**): Reconoce el problema, pero exige pruebas inmediatas.
     - `-1.5` (**Duda hacia resistencia**): Escuchado antes, fatigado de promesas genericas.
     - `-2.0` (**Resistencia / Escepticismo hostil**): Asume argumento de ventas encubierto o humo hasta ver evidencia concreta.
   - **Prohibicion de sesgo positivo:** Nunca supongas un estado inicial de interes ($+1.0$) o aceptacion ($+2.0$), salvo que el usuario lo indique expresamente.
5. **Proponer y Confirmar (Compuerta Obligatoria):** Presenta los arquetipos propuestos en una tabla o ficha clara con sus valores $R_0$, $P_0$, gatillos y $T_s$. Pide al usuario que los confirme (aunque sea como definicion tentativa) antes de pasar a la Etapa 2.

### Etapa 2: Confirmacion del Texto Base (Compuerta 2)

Una vez confirmadas las audiencias, valida el material exacto a procesar:

1. **Verificar existencia:** Determina si el texto ya fue provisto en la conversacion o si el usuario va a pegarlo o redactarlo ahora.
2. **Presentar para confirmar:**
   - Si el texto ya esta en la conversacion, **muestralo integramente** (o presenta el bloque exacto delimitado) junto con cualquier nota sobre elementos visuales presentes arriba del pliegue (*above the fold*), como diagramas, capturas o bloques de codigo.
   - Si aun no hay texto, solicitalo antes de continuar.
3. **Confirmar (Compuerta Obligatoria):** No inicies la simulacion hasta que el usuario confirme que ese es el texto definitivo a evaluar.

### Etapa 3: Simulacion Oracion por Oracion

Con audiencias y texto confirmados, ejecuta la auditoria de forma estrictamente secuencial:

1. **Evaluar Fase 0 (El Vistazo Cero / Above-the-Fold Triage):**
   - Modela el escaneo preatentivo de 3 a 5 segundos antes de leer la primera oracion.
   - Determina el Indice de Artefacto Visible ($I_A \in \{0, 1\}$) y si aplica Penalizacion por Densidad de Prosa ($WTP$, cuando hay mas de 3 parrafos continuos sin alivio visual en los primeros 600 px).
   - Calcula la Paciencia Efectiva de Entrada:
     $$P_{efectivo} = P_0 \times (0.5 + 0.5 \cdot I_A) - WTP$$
2. **Modelar Oracion por Oracion:**
   - Divide el texto en oraciones individuales (tratando tablas, bloques de codigo o esquemas como unidades discretas de artefacto).
   - Para **cada oracion**, calcula y reporta:
     - **Costo y Recarga de Paciencia ($P_n$):** Costo base de $-1$ token cada 10 palabras en prosa estandar, o $-2$ tokens cada 10 palabras si hay alta friccion (abstracciones, subordinadas largas). Suma recargas si entrega evidencia ($+10$ a $+50$ tokens).
     - **Cambio de Receptividad ($R_n$):** Ajuste en la escala $[-3.0, +3.0]$ segun cumpla gatillos de recarga o active gatillos de drenaje.
     - **Proceso de Pensamiento y Aceptacion:** Redacta en primera persona (breve y realista) la reaccion interna de cada perfil ante esa oracion especifica: que duda resuelve, que objecion dispara o por que gana/pierde confianza.
3. **Monitorear Umbrales Criticos:**
   - **Rescaneo de Fatiga ($P_n \le 30$ o $> 120$ palabras sin waypoint visual):** Señala cuando el lector rompe la lectura lineal para hacer scroll exploratorio.
   - **Regla de Abandono (Drop-Off):** Si $P_n \le 0$ y $R_n < +1.0$, declara **ABANDONO INMEDIATO** para ese perfil.

### Etapa 4: Diagnostico, Intervencion y Convergencia

Cuando una oracion provoca caida de $R$, drenaje severo o *drop-off*, aplica el arbol de decision de 4 niveles y propone correcciones concretas:

- **Si afecta a todos los perfiles:**
  - **Nivel 1 - Reescritura Local (Poda de Grasa):** Recortar adjetivos, introducciones de cortesia y rodeos; ir directo a datos y afirmaciones verificables.
  - **Nivel 2 - Inversion de Carga (Proof-First):** Mover el artefacto (codigo, tabla, esquema, metrica) **arriba** de la explicacion teorica.
- **Si afecta solo a un perfil (Trade-off entre audiencias):**
  - **Nivel 3 - Senalizacion y Salteo Guiado (Scaffolding):** Encapsular bloques densos en componentes etiquetados (ej. `[Detalle Tecnico / Codigo]`) para que perfiles con $T_s$ Media/Alta los salteen sin drenar $P_n$.
  - **Nivel 4 - Bifurcacion Estructural (Forking):** Externalizar desarrollos incompatibles a un apendice o enlace secundario para proteger la pieza principal.

#### Criterios Matematicos de Aprobacion Final

Un texto se considera validado solo si cumple las tres condiciones:

1. **Hito de la Primera Prueba:** El primer artefacto formal o dato contundente aparece antes de que el perfil con menor $P_0$ consuma el **40% de su presupuesto inicial**.
2. **Margen Critico de Seguridad:** Ningun perfil cae a $P_n \le 15$ sin haber alcanzado al menos $R_n \ge +1.0$.
3. **Umbral de Salida (Convergencia):** Al concluir el texto, todos los perfiles objetivo alcanzan $R \ge +2.0$ y el decisor principal alcanza $R \ge +2.5$.

## Parte 2: Referencia Rapida de Escalas y Formulas

### Escala de Receptividad ($R$)

| Valor | Estado | Significado Operativo |
| :--- | :--- | :--- |
| **-3.0** | Rechazo Activo / Cierre | Percepcion de humo, falsedad, arrogancia o incompetencia. |
| **-2.0** | Escepticismo Hostil | Asume venta encubierta o contenido generico (default perfiles frios/B2B). |
| **-1.5** | Duda hacia Resistencia | Desconfianza elevada; exige prueba inmediata antes de tolerar contexto. |
| **-1.0** | Duda Cauta | Reconoce el problema, pero mantiene reservas hasta ver evidencia. |
| **0.0** | Neutralidad | Formalmente correcto, pero aun sin valor diferencial percibido. |
| **+1.0** | Interes Validado | Vio la primera evidencia concreta; umbral de retencion alcanzado. |
| **+2.0** | Autoridad Aceptada | Reconoce rigor metodologico o tecnico; ve al autor como par/referente. |
| **+3.0** | Compromiso / Accion | Intencion directa de contratar, adoptar, compartir o comprar. |

### Ecuacion de Presupuesto de Paciencia ($P_n$)

$$P_n = P_{n-1} - \text{Costo de Lectura} + \text{Recompensa}$$

- **Costo base:** $-1$ token / 10 palabras (prosa clara) | $-2$ tokens / 10 palabras (alta friccion/abstraccion).
- **Recompensas:** Artefacto concreto (codigo, esquema, calculo): $+30$ a $+50$ tokens | Anclaje de dolor/negocio exacto: $+15$ a $+25$ tokens | Deduccion logica que resuelve una duda: $+10$ a $+20$ tokens.

## Errores Comunes a Evitar

- **Saltarse las compuertas:** Nunca inicies la simulacion oracion por oracion en el mismo turno en que propones las audiencias o sin confirmar el texto exacto.
- **Usar $R_0 \ge 0$ por defecto:** No asumas lectores entusiastas ni neutrales al inicio; calibra siempre entre `-1.0`, `-1.5` y `-2.0` segun verosimilitud.
- **Evaluar bloques gigantes en lugar de oraciones:** El analisis debe granularse oracion por oracion para detectar exactamente que frase dispara una objecion o agota la paciencia.
- **Omitir el monologo interno:** El puntaje numerico ($R_n, P_n$) siempre debe ir acompañado del proceso de pensamiento y aceptacion de cada perfil.