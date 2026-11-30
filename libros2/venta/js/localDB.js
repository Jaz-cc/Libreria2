/* =====================================================================
   localDB.js  —  Administración de datos locales en el dispositivo
   ---------------------------------------------------------------------
   IndexedDB  (base "LibreriaFantasyDB")
     · libros     -> copia del catálogo para consultarlo sin conexión
     · favoritos  -> libros marcados con ♥ por cada usuario
     · meta       -> datos de control (fecha de la última copia)
     · pendientes -> operaciones hechas SIN conexión, para sincronizarlas después
   LocalStorage
     · preferencias del catálogo (filtro, orden, casillas)
     · búsquedas recientes
   Todo se conserva al cerrar y volver a abrir el navegador.
   ===================================================================== */
(function () {
  "use strict";

  const NOMBRE_BD = "LibreriaFantasyDB";
  const VERSION_BD = 2; // v2: almacén "pendientes"
  let conexion = null;

  /* ---------------- APERTURA / CREACIÓN DE LA BASE ---------------- */
  function abrir() {
    if (conexion) return conexion;

    conexion = new Promise((resolver, rechazar) => {
      if (!("indexedDB" in window)) {
        rechazar(new Error("Este navegador no soporta IndexedDB"));
        return;
      }

      const solicitud = indexedDB.open(NOMBRE_BD, VERSION_BD);

      // Se ejecuta la primera vez (o al subir de versión): se crean los almacenes
      solicitud.onupgradeneeded = () => {
        const bd = solicitud.result;

        if (!bd.objectStoreNames.contains("libros")) {
          bd.createObjectStore("libros", { keyPath: "Id" });
        }
        if (!bd.objectStoreNames.contains("favoritos")) {
          const fav = bd.createObjectStore("favoritos", { keyPath: "clave" }); // "usuario-libro"
          fav.createIndex("porUsuario", "usuarioId", { unique: false });
        }
        if (!bd.objectStoreNames.contains("meta")) {
          bd.createObjectStore("meta", { keyPath: "clave" });
        }
        if (!bd.objectStoreNames.contains("pendientes")) {
          const pend = bd.createObjectStore("pendientes", { keyPath: "id", autoIncrement: true });
          pend.createIndex("porUsuario", "usuarioId", { unique: false });
        }
      };

      solicitud.onsuccess = () => {
        const bd = solicitud.result;
        // Si otra pestaña actualiza la versión, esta conexión se cierra para no bloquearla
        bd.onversionchange = () => { bd.close(); conexion = null; };
        resolver(bd);
      };
      solicitud.onblocked = () => console.warn("IndexedDB: cierra las otras pestañas de la tienda para actualizar la base local");
      solicitud.onerror = () => rechazar(solicitud.error);
    });

    return conexion;
  }

  // Convierte una petición de IndexedDB en promesa
  const promesa = peticion => new Promise((resolver, rechazar) => {
    peticion.onsuccess = () => resolver(peticion.result);
    peticion.onerror = () => rechazar(peticion.error);
  });

  // Ejecuta una operación dentro de una transacción
  async function operar(almacen, modo, accion) {
    const bd = await abrir();
    const tx = bd.transaction(almacen, modo);
    const resultado = await accion(tx.objectStore(almacen));
    await new Promise((resolver, rechazar) => {
      tx.oncomplete = resolver;
      tx.onerror = () => rechazar(tx.error);
      tx.onabort = () => rechazar(tx.error);
    });
    return resultado;
  }

  /* ======================= CATÁLOGO SIN CONEXIÓN ======================= */
  async function guardarCatalogo(libros) {
    await operar("libros", "readwrite", store => {
      store.clear();                         // se reemplaza la copia anterior
      libros.forEach(l => store.put(l));
    });
    await operar("meta", "readwrite", store =>
      store.put({ clave: "catalogo", fecha: new Date().toISOString(), cantidad: libros.length }));
  }

  async function obtenerCatalogo() {
    const libros = await operar("libros", "readonly", store => promesa(store.getAll()));
    const meta = await operar("meta", "readonly", store => promesa(store.get("catalogo")));
    return { libros: libros || [], fecha: meta ? new Date(meta.fecha) : null };
  }

  /* ============================ FAVORITOS ============================ */
  const claveFavorito = (usuarioId, libroId) => `${usuarioId}-${libroId}`;

  function agregarFavorito(usuarioId, libro) {
    return operar("favoritos", "readwrite", store => store.put({
      clave: claveFavorito(usuarioId, libro.Id),
      usuarioId,
      libroId: libro.Id,
      titulo: libro.Titulo,
      autor: libro.Autor,
      precio: libro.Precio,
      imagen: libro.Imagen,
      agregado: new Date().toISOString()
    }));
  }

  function quitarFavorito(usuarioId, libroId) {
    return operar("favoritos", "readwrite", store => store.delete(claveFavorito(usuarioId, libroId)));
  }

  // Todos los favoritos de un usuario (consulta por índice), más recientes primero
  async function listarFavoritos(usuarioId) {
    const lista = await operar("favoritos", "readonly",
      store => promesa(store.index("porUsuario").getAll(usuarioId)));
    return (lista || []).sort((a, b) => b.agregado.localeCompare(a.agregado));
  }

  async function borrarFavoritos(usuarioId) {
    const lista = await listarFavoritos(usuarioId);
    await operar("favoritos", "readwrite", store => lista.forEach(f => store.delete(f.clave)));
  }

  /* ================= OPERACIONES PENDIENTES (sin conexión) ================= */
  // op = { usuarioId, tipo: "agregarCarrito" | "cantidadCarrito" | "eliminarCarrito", ...datos }
  function agregarPendiente(op) {
    return operar("pendientes", "readwrite",
      store => promesa(store.add({ ...op, creado: new Date().toISOString() })));
  }

  // Pendientes de un usuario en el orden en que se hicieron
  async function listarPendientes(usuarioId) {
    const lista = await operar("pendientes", "readonly",
      store => promesa(store.index("porUsuario").getAll(usuarioId)));
    return (lista || []).sort((a, b) => a.id - b.id);
  }

  function eliminarPendiente(id) {
    return operar("pendientes", "readwrite", store => store.delete(id));
  }

  // Elimina las pendientes de un usuario que cumplan una condición
  async function eliminarPendientesSi(usuarioId, condicion) {
    const lista = (await listarPendientes(usuarioId)).filter(condicion);
    await operar("pendientes", "readwrite", store => lista.forEach(op => store.delete(op.id)));
    return lista.length;
  }

  /* ======================= LOCALSTORAGE (JSON) ======================= */
  function leer(clave, porDefecto) {
    try {
      const valor = localStorage.getItem(clave);
      return valor === null ? porDefecto : JSON.parse(valor);
    } catch {
      return porDefecto;
    }
  }

  function escribir(clave, valor) {
    try { localStorage.setItem(clave, JSON.stringify(valor)); }
    catch (e) { console.warn("No se pudo guardar en LocalStorage:", e); }
  }

  /* -------- Preferencias del catálogo -------- */
  const clavePrefs = usuarioId => `fantasy.preferencias.${usuarioId}`;
  const obtenerPreferencias = usuarioId => leer(clavePrefs(usuarioId), {});
  const guardarPreferencias = (usuarioId, prefs) => escribir(clavePrefs(usuarioId), prefs);

  /* -------- Búsquedas recientes (máximo 6, sin repetir) -------- */
  const MAX_BUSQUEDAS = 6;
  const claveBusquedas = usuarioId => `fantasy.busquedas.${usuarioId}`;

  function obtenerBusquedas(usuarioId) {
    return leer(claveBusquedas(usuarioId), []);
  }

  function guardarBusqueda(usuarioId, texto) {
    texto = (texto || "").trim();
    if (texto.length < 2) return obtenerBusquedas(usuarioId);
    const lista = obtenerBusquedas(usuarioId)
      .filter(b => b.texto.toLowerCase() !== texto.toLowerCase());
    lista.unshift({ texto, fecha: new Date().toISOString() });
    const recortada = lista.slice(0, MAX_BUSQUEDAS);
    escribir(claveBusquedas(usuarioId), recortada);
    return recortada;
  }

  function borrarBusquedas(usuarioId) {
    localStorage.removeItem(claveBusquedas(usuarioId));
  }

  window.LocalDB = {
    guardarCatalogo, obtenerCatalogo,
    agregarFavorito, quitarFavorito, listarFavoritos, borrarFavoritos,
    agregarPendiente, listarPendientes, eliminarPendiente, eliminarPendientesSi,
    obtenerPreferencias, guardarPreferencias,
    obtenerBusquedas, guardarBusqueda, borrarBusquedas
  };
})();
