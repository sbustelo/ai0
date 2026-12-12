# `j0.vfs`: Casos de Uso, Escenarios y DX

**Rol de este documento:** Especificación rectora de diseño y experiencia de desarrollo (DX) para `j0.vfs`. Toda decisión de bajo nivel (contratos internos, transporte HTTP, IndexedDB, locks o drivers en `CONTRACTS.md`) queda supeditada al cumplimiento de estos escenarios y principios.

---

## 1. Modelo mental y principios de DX

1. **La app declara intención, no física.** El código de aplicación opera sobre canales con nombre (`ui:`, `prefs:`, `work:`, `project:`, `app:`) y nunca acopla su lógica a `localStorage`, cookies, IndexedDB ni `fetch`. El boot de la app o el host (PHP, WordPress, Tauri) decide qué almacenamiento físico respalda cada canal.
2. **Nunca mentir sobre persistencia.** Si una escritura falla (cuota llena, storage bloqueado, sin red, conflicto con disco) o si el resultado no es verificable (una descarga por browser), el VFS lo informa explícitamente. Quedan prohibidos los fallbacks silenciosos a RAM y los avisos falsos de "Guardado".
3. **Adopción progresiva por capacidades.** Una app simple carga solo el núcleo; las capacidades pesadas o específicas de un entorno se suman como extensiones `--*`:
   * `0100-vfs` (core): mounts, canales lógicos, `ui:`, `prefs:`, IndexedDB, memoria y combinadores de cadenas de storage.
   * `0100-vfs--io`: intercambio con el usuario (Open, Drop, Paste, descarga/guardado, ZIP y cadenas de intake).
   * `0100-vfs--remote`: acceso a servidor (PHP, SQL, archivos en disco, descubrimiento de canales y sincronización offline).
   * `0100-vfs--fs`: acceso directo a archivos o carpetas locales en browsers con File System Access API.
   * `0100-vfs--wp` (u otros host plugins): adaptadores de servidor para entornos específicos como WordPress.

---

## 2. Escenarios y casos de uso

| # | Escenario / Tipo de app | Módulos `j0` | Canales típicos | Qué resuelve el VFS |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Anti-FOUC y preferencias de UI** (sitios HTML/PHP, `ai0`) | `0100-vfs` | `ui:`, `prefs:` | Tema e idioma en primer byte sin parpadeo; preferencias de interfaz aisladas en `prefs:` sin inflar cookies ni romper la UI si el storage está lleno. |
| **2** | **Herramienta local con write-back seguro** (`201-sprite-editor`, editores dev) | `0100-vfs` + `--remote` | `draft:`, `disk:` | Borrador inmediato en browser y guardado atómico a disco con control de revisión; detecta cambios externos sin pisar trabajo. |
| **3** | **App creativa local con imágenes y ZIP** (`ipax-backdrop Editor`) | `0100-vfs` + `--io` | `work:` (IDB) | Autosave local con imágenes y JSON en un árbol real; carga/guardado de paquetes ZIP; dropzones sobre canvas y exportación de PNG/JPG. |
| **4** | **File Manager / App Desktop** (`ai0`, `Binders` en PHP o Tauri/Rust) | `0100-vfs` + `--remote` (o `j0.host`) | `project:`, `index:`, `meta:` | Acceso arbitrario al árbol de archivos del disco, creación de archivos como producto, discovery físico desde el host y uso de SQLite. |
| **5** | **Configs públicos (JSON) vs. protegidos (PHP)** (`ai0`, `Binders`) | `0100-vfs` + `--remote` | `public-cfg:`, `private-cfg:` | Escribe JSON estándar cuando puede ser público, o delega al host la escritura de `.php` protegidos con guarda `J0_EXEC` para evitar fugas por HTTP. |
| **6** | **App web clásica en hosting PHP + MySQL** (SaaS, CMS, admin) | `0100-vfs` + `--remote` | `prefs:`, `app:` | Misma API de archivos/datos contra tablas MySQL o SQLite vía PHP con sesión y CSRF; funciona en hosting compartido sin depender de verbos HTTP bloqueados. |
| **7** | **Plugin de WordPress (Host Plugin)** | `0100-vfs` + `--remote` + `--wp` | `wp-options:`, `wp-media:`, `wp-data:` | Expone la API de storage de WordPress (`wp_options`, Media Library, `$wpdb`) usando nonces y permisos nativos de WP, sin cambiar el JS de la app. |
| **8** | **App offline-first con sincronización en nube** (`Binders` sync, multi-dispositivo) | `0100-vfs` + `--remote` | `notes:` (espejo local + nube) | Trabajo continuo sin conexión, registro local de cambios y borrados, sincronización automática al reconectar y preservación de ambas copias en conflicto. |
| **9** | **App HTML pura sin servidor / Widget en host hostil** | `0100-vfs` (+ `--io` / `--fs`) | `file:`, `folder:`, `widget:` | Abrir y guardar sobre el mismo JSON o carpeta local sin backend PHP; en hosts de terceros (WordPress, extensiones), aísla claves y avisa si el host bloquea storage. |

---

## 3. Cadenas de Storage (salida y lectura)

En lugar de elegir por llamada si un dato va a cookie, `localStorage` o servidor, el arquitecto define **cadenas declarativas** al montar los canales. Todas las cadenas exponen exactamente la misma interfaz de lectura/escritura hacia la app.

### Tipos de cadenas soportadas
* **Cadena secuencial / Failsafe (`stack`):** intenta el primer destino; si no está disponible o no tiene el dato, baja al siguiente emitiendo un aviso explícito de degradación.
* **Cadena paralela (`tee`):** escribe en varios destinos a la vez con una política explícita de confirmación (`all`: todos deben confirmar; `primary`: basta el principal; `any`: basta uno).
* **Cadena condicional (`route`):** evalúa reglas por patrón de ruta (glob) y envía cada ruta al canal que corresponde. No decide por contenido, tipo ni tamaño, porque lecturas y borrados solo conocen la ruta.
* **Espejo offline (`mirror`):** combina un canal local transaccional (IDB) con uno remoto o de disco; encola cambios y borrados mientras no hay conexión o permiso, y sincroniza al recuperarse.

### Ejemplo de DX en el boot de una app
```js
// 1. UI crítica (anti-FOUC): cookie arriba para SSR, respaldo en localStorage
vfs.mount('ui', vfs.tee([cookieUi, localUi], { ack: 'primary', readOrder: 'first' }));

// 2. Canal condicional por ruta (glob): imágenes a IDB, configs privados a PHP protegido, resto a local. La nube se suma con `mirror` (E3), nunca con `tee` ni `stack`
vfs.mount('work', vfs.route([
  { match: '/img/**',     use: 'idb:/' },
  { match: '/private/**', use: 'php-guard:/' },
  { default: 'local:/' }
]));

// 3. El código de la app solo usa el canal lógico
await vfs.write('work:/img/hero.jpg', jpgBlob);
await vfs.write('work:/private/settings.json', cfgObj); // PHP lo guarda protegido con J0_EXEC
```

### Canales creados dinámicamente por el host
El servidor (PHP, WordPress o Tauri) puede descubrir recursos en disco o base de datos y publicar qué canales tiene disponibles para esa sesión. El cliente los descubre al arrancar (`await vfs.discover('/api/vfs')`) y los monta con sus permisos reales. Si una app entrega a un script un handle acotado (`vfs.open('project:/plugins/foo/')`), el cliente respeta ese prefijo por ergonomía y el host aplica el ACL real.

---

## 4. Cadenas de Intake / Recepción (entrada del usuario)

Una aplicación moderna recibe archivos por múltiples vías: arrastrar y soltar (**Drop**), menú de escritorio **Open**, o pegar desde el portapapeles (**Paste**). En `j0.vfs--io`, todas convergen en una sola cadena de recepción para reducir la fricción del usuario y evitar código duplicado.

### Cómo funciona la cadena
1. **Inspección única previa:** al recibir uno o más archivos, `--io` inspecciona una sola vez los primeros bytes (magic bytes), el tipo MIME y el nombre. Ningún eslabón vuelve a abrir el archivo solo para adivinar qué es.
2. **Recorrido con bubbling por zonas (modelo Keynote / app de escritorio):**
   * En un **Drop**, la cadena se arma subiendo desde la zona bajo el cursor hasta el viewport global (`root`), que actúa como failsafe:
     `[data-j0-dropzone="box"]` -> `[data-j0-dropzone="stage"]` -> `[data-j0-dropzone="sidebar"]` -> `root`.
   * En **Open** o **Paste**, la cadena arranca en el contexto activo (documento en foco) y sube hasta `root`.
3. **Tres respuestas posibles en cada eslabón:**
   * `'handled'`: el eslabón procesó el archivo y corta la cadena.
   * `'pass'`: el archivo no le corresponde (o falló la validación interna) y sube al siguiente eslabón.
   * `{ transform: nextItem }`: el eslabón convierte el archivo (localmente o vía una API externa) y reinyecta el resultado en la cadena para que lo tome el eslabón correspondiente.

### Casos concretos de cadenas de Intake

**Caso A: Editor visual / estilo Keynote (`ipax-backdrop Editor` o app multi-documento)**
* El usuario suelta un `.jpg` sobre una caja marcada como receptor de fondo -> la caja cambia su background (`handled`).
* Suelta un `.jpg` en el stage fuera de una caja -> el stage crea un nuevo objeto imagen (`handled`).
* Suelta un `.jpg` sobre el sidebar de slides -> crea un slide nuevo con esa imagen (`handled`).
* Suelta un `.jpg` fuera del documento, en el viewport (`root`) -> crea un documento nuevo (`handled`).
* Suelta un `.zip` sobre la caja de fondo -> la caja lo inspecciona, ve que no es una imagen y devuelve `pass` -> el stage devuelve `pass` -> `root` detecta que es un paquete de proyecto propio y pregunta si abre un documento nuevo (`handled`).

**Caso B: Menú global `Open` en una app de planillas**
* Llega un `.txt` -> el eslabón de texto lo inspecciona; si tiene estructura tabular lo transforma en CSV y lo reinyecta (`transform`), si no, devuelve `pass`.
* Llega un `.xls` -> el eslabón de importación legacy lo envía a un servicio de parsing externo que devuelve un CSV y lo reinyecta en la cadena (`transform`).
* Llega un `.zip` -> el eslabón de paquetes revisa si contiene el manifest propio de la app; si coincide, abre el proyecto (`handled`).
* Si ningún eslabón acepta el archivo, se emite un evento único de archivo no soportado para que la UI avise al usuario en un solo lugar.

```js
// Registro declarativo de zonas con bubbling
vfs.io.zone('bg-box', {
  accept: ['image/*'], // feedback visual en dragover
  async handle(item, ctx) {
    if (item.kind !== 'image') return 'pass'; // un ZIP acá sube hacia stage / root
    await applyBoxBackground(ctx.zoneEl, item.file);
    return 'handled';
  }
});

vfs.io.zone('root', { // viewport failsafe
  accept: ['*/*'],
  async handle(item) {
    if (item.magic === 'zip' && await isOwnProjectZip(item.file)) {
      await openNewDocumentFromZip(item.file);
      return 'handled';
    }
    if (item.kind === 'image') {
      await createNewDocumentWithImage(item.file);
      return 'handled';
    }
    return 'pass';
  }
});
```

---

## 5. Detalles de diseño en casos críticos

### A. JSON públicos vs. PHP protegidos con `J0_EXEC`
* Para archivos de usuario o assets públicos, el host usa un store de archivos estándar (`FsStore` / `JsonFileStore`).
* Cuando una app necesita guardar configuración o datos dentro de `public_html` sin exponerlos por HTTP directo, el cliente JS **nunca envía código PHP**. Escribe JSON normal en un canal dedicado y el adaptador del servidor serializa los datos como archivo `.php` anteponiendo la guarda `defined('J0_EXEC') or exit;` de forma determinista.

### B. Anti-FOUC con degradación si no hay cookies
1. **Capa 1 (SSR exacto en PHP):** cookie compacta `j0_ui` (mapa cerrado de claves como `theme` e `lang`). PHP renderiza el atributo correcto en el primer byte.
2. **Capa 2 (sin cookies o HTML estático):** el canal `ui:` replica en paralelo hacia `localStorage`. Un script inline bloqueante de ~5 líneas en `<head>` (antes del CSS) lee ese valor y aplica el atributo en `<html>` antes del primer paint.
3. **Capa 3 (primera visita sin cookies ni storage):** `prefers-color-scheme` como valor inicial del sistema operativo.

### C. Plugins de host (`0100-vfs--wp` como referencia)
El núcleo de `j0.vfs` no sabe si detrás de un canal remoto hay PHP plano, WordPress o Rust/Tauri. Un plugin de host solo implementa la misma interfaz de 5 operaciones del lado servidor y su mecanismo nativo de autenticación/permisos:
* **PHP standalone (`0100-vfs--remote`):** sesión same-origin + CSRF, `FsStore`, `JsonFileStore`, `PhpReturnStore`, `SqliteStore` / `PdoStore`.
* **WordPress (`0100-vfs--wp`):** endpoint bajo WP REST API con `wp_verify_nonce()` + `current_user_can()`, mapeado a `wp_options`, `wp_usermeta`, Media Library y `$wpdb`.
* **Desktop (`j0.host` en Tauri/Binders):** puente nativo a disco local y SQLite sin servidor HTTP.

---

## 6. Mapa de etapas y cumplimiento

| Etapa | Módulos entregados | Escenarios habilitados |
| :--- | :--- | :--- |
| **E1 (Milestone 1)** | `0100-vfs` core (mounts, `ui:`, `prefs:`, IDB, `stack`/`tee`/`route`) + `0100-vfs--remote` base (`FsStore`, `JsonFileStore`, CAS/`ifRev`, migración de `ai0` y `201-sprite-editor`) | Escenarios 1, 2, 4 (base), 5, 6 (base) y 9 (widgets) |
| **E2 (Host I/O y FS)** | `0100-vfs--io` (Open/Drop/Paste, cadenas de Intake con bubbling/transform, ZIP) + `0100-vfs--fs` (FSA) + migración de `ipax-backdrop Editor` | Escenarios 3 y 9 (HTML sin servidor) |
| **E3 (Sync y Host Plugins)** | `mirror` offline con journal WAL + `SqliteStore` + `0100-vfs--wp` + adaptador `j0.host` (Tauri) | Escenarios 4 (completo), 7 y 8 |