# Metodologia XDM-DRAM (Dynamic Receptivity & Attention Model)

## Fundamento Teorico

La Metodologia XDM-DRAM modela la lectura no como un consumo pasivo, sino como una **transaccion economica en tiempo real**. El lector invierte un capital escaso y no renovable (**Presupuesto de Paciencia**, $P$) a cambio de un valor tangible (**Evidencia / Recompensa Cognitiva**, que eleva su **Receptividad**, $R$). Si el costo de lectura agota la paciencia antes de validar la utilidad del texto, el lector abandona la pagina (*drop-off*).

---

## Fase 0: El Filtro del Vistazo Cero (Pre-attentive Visual Scan)

Los lectores ejecutivos y tecnicos no inician la lectura secuencial de inmediato. Antes de procesar la primera oracion, ejecutan un **escaneo preatentivo de 3 a 5 segundos** para evaluar si el costo de atencion proyectado justifica el esfuerzo. Este mecanismo se reactiva periodicamente cada vez que la concentracion decae o el lector se pregunta: *"Falta mucho?"*.

```
                     [ ENTRADA A LA PAGINA ]
                                |
                                v
                   FASE 0: EL VISTAZO CERO (3s)
                    (Above-the-Fold Triage)
                                |
       +------------------------+------------------------+
       v                                                 v
 [ PARED DE TEXTO ]                            [ ARTEFACTO VISIBLE ]
- 0 imagenes / esquemas                       - Interfaz real / diagrama
- Densidad de prosa alta                      - Citas de impacto visual
- Estructura de "ensayo"                      - Escaneo jerarquico claro
       |                                                 |
       v                                                 v
 Penalizacion Severa                           Bonificacion Inmediata
  P_0 cae un 50% a 70%                          P_0 recarga (+20 a +40)
  Riesgo de rebote: 80%                         R_0 sube (+0.5 a +1.0)
       |                                                 |
       v                                                 v
 Lectura abortada                               Comienza lectura lineal
(Drop-off pre-lectura)                            (Oracion 1 en adelante)
```

### Parametros del Vistazo Cero

1. **Indice de Artefacto Visible ($I_A \in \{0, 1\}$):**
   - **$I_A = 0$ (Ausente):** Solo texto. La prueba visual esta enterrada varios scrolls mas abajo.
   - **$I_A = 1$ (Presente):** Hay una captura anonimizada, un esquema estructural, una tabla de contraste o un diagrama visible sin scroll o con desplazamiento minimo (menos de 90 palabras de texto antes de la muestra).
2. **Penalizacion por Densidad de Prosa ($WTP$ - Wall of Text Penalty):**
   - Si en los primeros 600 pixeles verticales hay mas de 3 parrafos continuos sin elementos de alivio cognitivo (citas destacadas, listas o esquemas), se activa una penalizacion del **-50% sobre el presupuesto de paciencia inicial** (o descuento directo equivalente).

### Formula de Paciencia Efectiva de Entrada ($P_{efectivo}$)

$$P_{efectivo} = P_0 \times (0.5 + 0.5 \cdot I_A) - WTP$$

- **Caso Negativo (Pared de texto, sin artefacto visible):**
  Un VP de Ingenieria con $P_0 = 80$ tokens que se topa con cuatro parrafos de prosa ve su paciencia reducida instantaneamente:
  $$P_{efectivo} = 80 \times 0.5 - 20 = 20 \text{ tokens (equivalente a ~8 segundos de lectura)}$$
  *Resultado:* Si en las proximas dos lineas no encuentra una cifra o prueba contundente, **abandona la pagina antes de llegar al parrafo 3**.

- **Caso Optimo (Artefacto visible en el fold + cita de impacto):**
  $$P_{efectivo} = 80 \times 1.0 + 20 \text{ (bonificacion por evidencia visual)} = 100 \text{ tokens}$$
  *Resultado:* Gana suficiente credito de atencion para procesar la explicacion del problema sin impaciencia.

### Los Rescaneos de Fatiga y Puntos de Rescate Visual (Visual Waypoints)

La lectura nunca se mantiene lineal por mas de **150 a 200 palabras continuas**. Cuando el presupuesto temporal se desgasta y llega a $P \le 30$, el lector rompe la lectura oracion por oracion, levanta la vista y hace un scroll rapido hacia abajo para responder:

1. *Cuanto falta para que esto termine?*
2. *Lo que sigue es mas texto denso o hay material concreto?*
3. *Vale la pena seguir leyendo o me estan vendiendo humo?*

```
   Lectura Lineal (~150 palabras)
               |
               v
        Umbral de Fatiga (P <= 30)
               |
               v
        RESCANEO RAPIDO (Scroll de 1.5 seg)
               |
      +--------+--------+
      v                 v
[ Mas prosa gris ] [ Nuevo Artefacto ]
      |            (Codigo, tabla, esquema)
      v                 |
  DROP-OFF              v
(Cierra pestana)   Recarga de Emergencia
                   (P = P + 35) y retoma
                   lectura focalizada
```

- **Distancia Maxima entre Artefactos:** Ningun bloque explicativo debe superar las **120 palabras** sin un elemento de anclaje (codigo, esquema, tabla o imagen de evidencia).
- **Funcion del Waypoint:** Actua como punto de guardado. El lector salta la prosa intermedia hacia el artefacto, valida el concepto visualmente y, si le interesa, vuelve a leer el contexto.

---

## Fase 1: Calibracion de Arquetipos (Audiencias)

Antes de redactar o evaluar, se definen entre **2 y 4 perfiles de lectores clave** con intereses en tension (por ejemplo: negocio vs. ingenieria, generalista vs. especialista).

```
+--------------------------------------------------------+
| [Arquetipo / Perfil]                                   |
| 1. Receptividad Inicial (R_0): Sesgo de entrada        |
| 2. Presupuesto Inicial (P_0):  Tokens de atencion base |
| 3. Gatillos de Drenaje:        Que le hace perder tiempo|
| 4. Gatillos de Recarga:        Que considera evidencia |
| 5. Tolerancia al Salto (T_s):  Capacidad de salteo     |
+--------------------------------------------------------+
```

1. **Receptividad Inicial ($R_0 \in [-3.0, +3.0]$):**
   - Por defecto operacional se asigna un estado negativo verosimil: `-1.0` (dudas cautas), `-1.5` (dudas hacia resistencia) o `-2.0` (escepticismo hostil / resistencia). Nunca se supone interes o aceptacion inicial sin instruccion expresa.
2. **Presupuesto de Paciencia Inicial ($P_0 \in [50, 120]$ tokens):**
   - Representa los segundos iniciales o palabras que el lector concede por curiosidad antes de exigir una prueba de valor (ej. ejecutivo saturado: $P_0 = 60$; investigador: $P_0 = 120$).
3. **Gatillos de Drenaje ($-\Delta P$):**
   - Contenido percibido como ruido: prosa inflada, teoria obvia, autobombo, citas innecesarias, adjetivos sin metricas.
4. **Gatillos de Recarga ($+\Delta P$ / $+\Delta R$):**
   - Contenido considerado oro puro: esquema formal, bloque de codigo, metrica de impacto financiero, caso de borde resuelto.
5. **Tolerancia al Salto (Skippability, $T_s \in \{\text{Baja}, \text{Media}, \text{Alta}\}$):**
   - *Alta:* Si ve un bloque tecnico demarcado, lo saltea sin frustrarse.
   - *Baja:* Si el contenido denso esta mezclado en la prosa regular, asume que todo el texto es incomprensible y abandona.

---

## Fase 2: Reglas de Dinamica del Sistema (Metricas y Tasas)

### 1. Escala de Receptividad ($R$)

- **-3.0 (Rechazo Activo / Cierre):** Percepcion de humo, falsedad, arrogancia o incompetencia.
- **-2.0 (Escepticismo Hostil):** Asume que el texto es un argumento de ventas encubierto o contenido generico.
- **-1.5 (Duda hacia Resistencia):** Predisposicion critica; exige evidencia inmediata antes de conceder atencion.
- **-1.0 (Duda Cauta):** Reconoce el problema planteado, pero exige pruebas inmediatas.
- **0.0 (Neutralidad):** Considera el texto formalmente correcto, pero aun no ve valor diferencial.
- **+1.0 (Interes Validado / Umbral de Retencion):** Vio la primera evidencia concreta. A partir de aqui tolera contexto y explicaciones.
- **+2.0 (Autoridad Aceptada):** Reconoce rigor metodologico o tecnico. Considera al autor un par o referente.
- **+3.0 (Compromiso / Intencion de Accion):** Desea contratar, adoptar el marco, compartir la pieza o comprar la solucion.

### 2. Dinamica del Presupuesto de Paciencia ($P$)

$$P_n = P_{n-1} - \text{Costo de Lectura} + \text{Recompensa}$$

- **Costo de Lectura base:**
  - Prosa estandar / Contexto: **-1 token por cada 10 palabras**.
  - Friccion añadida (abstracciones, oraciones subordinadas largas): **-2 tokens por cada 10 palabras**.
- **Recompensa (Recarga):**
  - Artefacto concreto (codigo, esquema, diagrama visual, calculo): **+30 a +50 tokens**.
  - Frase de anclaje de negocio o dolor empatico exacto: **+15 a +25 tokens**.
  - Deduccion logica rigurosa que resuelve una duda previa: **+10 a +20 tokens**.

### 3. Regla de Abandono (Drop-Off Rule)

$$\text{Si } P_n \le 0 \quad \text{y} \quad R_n < +1.0 \implies \mathbf{ABANDONO\ INMEDIATO\ (Drop\text{-}off)}$$

El lector tolera que su paciencia disminuya siempre y cuando su nivel de conviccion ($R$) este aumentando. Si la paciencia se agota mientras todavia desconfia ($R < +1.0$), se pierde al lector.

---

## Fase 3: Matriz de Ejecucion Secuencial

El texto se audita oracion por oracion (o por unidad de artefacto). Ejemplo de formato de salida:

| Oracion / Bloque | Costo (Palabras / Formato) | Perfil A (ej. Negocio) | Perfil B (ej. Tecnico) | Estado del Sistema |
| :--- | :--- | :--- | :--- | :--- |
| **Oracion 1** | 22 palabras *(Apertura directa)* | R: -1.5 -> -1.0 / P: 80 -> 78. *"Va directo al grano."* | R: -2.0 -> -1.8 / P: 60 -> 58. *"Problema real, pero aun no vi codigo."* | **Estable** |
| **Oracion 2** | 45 palabras *(Contexto abstracto)* | R: -1.0 -> -1.3 / P: 78 -> 69. *"Demasiados antecedentes."* | R: -1.8 -> -2.3 / P: 58 -> 49. *"Relleno. Donde esta la arquitectura."* | **Alerta de Friccion** |

---

## Fase 4: Arbol de Decisiones y Resolucion de Trade-Offs

```
                La oracion provoco caida de R o P <= 0?
                                   |
                                  SI
                                   |
              +--------------------+--------------------+
              v                                         v
 Afecta a TODOS los perfiles?             Afecta solo a UN perfil (Trade-off)?
              |                                         |
              v                                         v
        NIVEL 1 o 2                                NIVEL 3 o 4
    (Reescritura Local /                       (Senalizacion /
     Inversion de Carga)                         Bifurcacion)
```

### Nivel 1: Reescritura Local (Poda de Grasa)

- **Diagnostico:** La oracion dice en 40 palabras lo que puede expresarse en 12.
- **Accion:** Eliminar adjetivos, suprimir introducciones de cortesia (*"En el vertiginoso mundo de..."*), podar antecedentes y transformar explicaciones pasivas en afirmaciones directas con datos.

### Nivel 2: Inversion de Carga (Proof-First / Artefacto Primero)

- **Diagnostico:** El texto intenta convencer mediante retorica antes de haber mostrado la prueba.
- **Accion:** Mover el ejemplo, la tabla comparativa, el grafico o el bloque de codigo **arriba** de la explicacion. La prosa posterior solo desglosa lo que el lector ya vio.

### Nivel 3: Senalizacion y Salteo Guiado (Scaffolding & Skippability)

- **Diagnostico:** Conflicto de audiencias. El bloque tecnico es obligatorio para el especialista (Perfil B), pero aburre al decisor de negocio (Perfil A).
- **Accion:** Encapsular el contenido en componentes visualmente tipificados (bloques de codigo, tablas de especificaciones, notas tecnicas etiquetadas como `[Detalle de Implementacion]`) para que el Perfil A lo saltee sin drenar $P_n$.

### Nivel 4: Bifurcacion Estructural (Forking)

- **Diagnostico:** Incompatibilidad irreconciliable entre perfiles (ej. demostracion matematica de 15 paginas vs. resumen ejecutivo financiero).
- **Accion:** Separar la publicacion. Reducir la pieza principal a una estructura piramidal centrada en impacto y artefacto central, y externalizar el desarrollo exhaustivo a un apendice o enlace tecnico.

---

## Fase 5: Criterios de Aprobacion y Convergencia

Un texto queda validado unicamente si cumple tres condiciones matematicas:

1. **Hito de la Primera Prueba (First Proof Milestone):** El primer artefacto formal (codigo, esquema, tabla comparativa o dato operativo contundente) aparece antes de que el perfil con menor $P_0$ haya consumido el **40% de su presupuesto inicial**.
2. **Margen Critico de Seguridad:** En ningun punto del recorrido ningun perfil desciende a $P \le 15$ sin que su receptividad haya alcanzado al menos $R \ge +1.0$.
3. **Umbral de Salida (Convergencia):** Al llegar a la conclusion, **todos los perfiles objetivo deben situarse en $R \ge +2.0$** y al menos el perfil decisor principal debe ubicarse en **$R \ge +2.5$**.
