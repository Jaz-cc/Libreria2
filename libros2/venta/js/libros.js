/* =====================================================================
   libros.js  —  Catálogo generado del lado del cliente
   - Obtiene los libros de la API con fetch (asíncrono)
   - Construye cada tarjeta con JavaScript
   - Filtra, ordena y agrega al carrito SIN recargar la página
   - Datos locales (localDB.js):
       · favoritos en IndexedDB
       · copia del catálogo en IndexedDB para verlo sin conexión
       · preferencias de filtro/orden en LocalStorage
   ===================================================================== */

const estadoCatalogo = {
  libros: [],          // datos recibidos de la API
  carrito: [],         // items del carrito del usuario
  filtro: "",
  orden: "titulo",
  soloDisponibles: false,
  soloFavoritos: false,
  favoritos: new Set(),  // Ids de libros favoritos (desde IndexedDB)
  copiaLocal: null       // fecha de la copia local si se está usando sin conexión
};

/* ---------- PREFERENCIAS (LocalStorage) ---------- */
function cargarPreferencias() {
  const p = LocalDB.obtenerPreferencias(App.usuario().id);
  estadoCatalogo.filtro = p.filtro || "";
  estadoCatalogo.orden = p.orden || "titulo";
  estadoCatalogo.soloDisponibles = !!p.soloDisponibles;
  estadoCatalogo.soloFavoritos = !!p.soloFavoritos;
}

function guardarPreferencias() {
  const { filtro, orden, soloDisponibles, soloFavoritos } = estadoCatalogo;
  LocalDB.guardarPreferencias(App.usuario().id, { filtro, orden, soloDisponibles, soloFavoritos });
}

/* ---------- FAVORITOS (IndexedDB) ---------- */
async function cargarFavoritos() {
  try {
    const lista = await LocalDB.listarFavoritos(App.usuario().id);
    estadoCatalogo.favoritos = new Set(lista.map(f => f.libroId));
  } catch (e) {
    console.warn("No se pudieron leer los favoritos:", e);
  }
}

async function alternarFavorito(libro, boton) {
  const usuarioId = App.usuario().id;
  const esFavorito = estadoCatalogo.favoritos.has(libro.Id);
  try {
    if (esFavorito) {
      await LocalDB.quitarFavorito(usuarioId, libro.Id);
      estadoCatalogo.favoritos.delete(libro.Id);
      App.toast(`"${libro.Titulo}" se quitó de favoritos`);
    } else {
      await LocalDB.agregarFavorito(usuarioId, libro);
      estadoCatalogo.favoritos.add(libro.Id);
      App.toast(`"${libro.Titulo}" se guardó en favoritos`, "ok");
    }
    // Si se está viendo "solo favoritos" hay que volver a pintar; si no, solo el botón
    if (estadoCatalogo.soloFavoritos) renderCatalogo();
    else { pintarCorazon(boton, !esFavorito); actualizarContadorFavoritos(); }
  } catch (e) {
    console.error(e);
    App.toast("No se pudo guardar el favorito en este dispositivo", "error");
  }
}

function pintarCorazon(boton, activo) {
  boton.replaceChildren(App.icono(activo ? "heart-fill" : "heart"));
  boton.setAttribute("aria-pressed", String(activo));
  boton.setAttribute("aria-label", activo ? "Quitar de favoritos" : "Agregar a favoritos");
  boton.style.color = activo ? "#C0504D" : "#947026";
}

function actualizarContadorFavoritos() {
  const etiqueta = document.getElementById("contadorFavoritos");
  if (etiqueta) etiqueta.textContent = `(${estadoCatalogo.favoritos.size})`;
}

/* ---------- CARGA INICIAL (petición asíncrona) ---------- */
async function cargarLibros() {
  const contenedor = document.getElementById("contenedor-libros");
  const usuario = App.usuario();
  App.skeleton(contenedor, 8);
  cargarPreferencias();
  await cargarFavoritos();

  try {
    // Las dos peticiones se hacen en paralelo
    const [libros, carrito] = await Promise.all([
      App.api("/libro"),
      App.api(`/carrito/usuario/${usuario.id}`).catch(() => [])
    ]);

    estadoCatalogo.libros = Array.isArray(libros) ? libros : [];
    // Se suman las operaciones hechas sin conexión que aún no se sincronizan
    estadoCatalogo.carrito = await App.aplicarPendientesCarrito(Array.isArray(carrito) ? carrito : []);
    estadoCatalogo.copiaLocal = null;
    renderCatalogo();

    // Se guarda una copia en IndexedDB para la próxima vez que no haya conexión
    // Antes de reemplazarla, se compara con la copia anterior para avisar de cambios en favoritos
    LocalDB.obtenerCatalogo()
      .catch(() => ({ libros: [] }))
      .then(anterior => {
        window.Notificaciones?.revisarFavoritos(estadoCatalogo.libros, anterior.libros, estadoCatalogo.favoritos);
        return LocalDB.guardarCatalogo(estadoCatalogo.libros);
      })
      .catch(e => console.warn("No se pudo guardar la copia local:", e));
  } catch (error) {
    console.error("Error al cargar libros:", error);

    // Sin conexión con la API: se recupera la última copia guardada en el dispositivo
    try {
      const copia = await LocalDB.obtenerCatalogo();
      if (copia.libros.length > 0) {
        estadoCatalogo.libros = copia.libros;
        estadoCatalogo.copiaLocal = copia.fecha;
        renderCatalogo();
        App.toast("Sin conexión: se muestra el catálogo guardado en este dispositivo", "error");
        return;
      }
    } catch (e) {
      console.warn("No hay copia local disponible:", e);
    }

    contenedor.replaceChildren(
      App.el("div", { class: "col-12 text-center py-5" }, [
        App.el("p", { text: "No fue posible cargar el catálogo." }),
        App.el("button", { class: "catalogo-btn-buscar", onclick: cargarLibros },
          [App.icono("arrow-clockwise"), " Reintentar"])
      ])
    );
  }
}

/* ---------- BARRA DE FILTROS (generada con JS) ---------- */
function crearBarraFiltros() {
  const contenedor = document.getElementById("contenedor-libros");
  if (document.getElementById("barraFiltros")) return;

  const buscar = App.el("input", {
    type: "search", placeholder: "Filtrar por título o autor…", "aria-label": "Filtrar libros",
    oninput: e => { estadoCatalogo.filtro = e.target.value.trim().toLowerCase(); guardarPreferencias(); renderCatalogo(); }
  });
  buscar.value = estadoCatalogo.filtro;

  const orden = App.el("select", {
    "aria-label": "Ordenar libros",
    onchange: e => { estadoCatalogo.orden = e.target.value; guardarPreferencias(); renderCatalogo(); }
  }, [
    App.el("option", { value: "titulo", text: "Título (A-Z)" }),
    App.el("option", { value: "precio-asc", text: "Precio: menor a mayor" }),
    App.el("option", { value: "precio-desc", text: "Precio: mayor a menor" }),
    App.el("option", { value: "stock", text: "Más disponibles" })
  ]);
  orden.value = estadoCatalogo.orden;

  const disponibles = App.el("label", {}, [
    App.el("input", {
      type: "checkbox", checked: estadoCatalogo.soloDisponibles,
      onchange: e => { estadoCatalogo.soloDisponibles = e.target.checked; guardarPreferencias(); renderCatalogo(); }
    }),
    "Solo disponibles"
  ]);

  const favoritos = App.el("label", {}, [
    App.el("input", {
      type: "checkbox", checked: estadoCatalogo.soloFavoritos,
      onchange: e => { estadoCatalogo.soloFavoritos = e.target.checked; guardarPreferencias(); renderCatalogo(); }
    }),
    App.icono("heart-fill"), " Mis favoritos ",
    App.el("span", { id: "contadorFavoritos" })
  ]);

  const contador = App.el("span", { id: "contadorLibros", class: "app-contador" });

  const aviso = App.el("div", { id: "avisoCopiaLocal", class: "w-100 small", hidden: true,
    style: "background:#FFF3D6;color:#8A6312;padding:10px 14px;border-radius:8px" });

  contenedor.before(App.el("div", { id: "barraFiltros", class: "app-barra" },
    [aviso, buscar, orden, disponibles, favoritos, contador]));
}

/* ---------- APLICAR FILTRO + ORDEN ---------- */
function librosVisibles() {
  const { libros, filtro, orden, soloDisponibles, soloFavoritos, favoritos } = estadoCatalogo;

  const lista = libros.filter(l =>
    (!filtro || (l.Titulo || "").toLowerCase().includes(filtro) || (l.Autor || "").toLowerCase().includes(filtro)) &&
    (!soloDisponibles || l.Stock > 0) &&
    (!soloFavoritos || favoritos.has(l.Id))
  );

  const comparadores = {
    "titulo": (a, b) => (a.Titulo || "").localeCompare(b.Titulo || "", "es"),
    "precio-asc": (a, b) => a.Precio - b.Precio,
    "precio-desc": (a, b) => b.Precio - a.Precio,
    "stock": (a, b) => b.Stock - a.Stock
  };
  return lista.sort(comparadores[orden]);
}

/* ---------- RENDER DEL CATÁLOGO ---------- */
function renderCatalogo() {
  crearBarraFiltros();

  const contenedor = document.getElementById("contenedor-libros");
  const vacio = document.getElementById("catalogoVacio");
  const contador = document.getElementById("contadorLibros");
  const visibles = librosVisibles();

  contador.textContent = `${visibles.length} de ${estadoCatalogo.libros.length} libros`;
  actualizarContadorFavoritos();

  // Aviso cuando los datos vienen de la copia local (IndexedDB)
  const aviso = document.getElementById("avisoCopiaLocal");
  aviso.hidden = !estadoCatalogo.copiaLocal;
  if (estadoCatalogo.copiaLocal) {
    aviso.replaceChildren(App.icono("wifi-off"),
      ` Sin conexión con el servidor. Catálogo guardado en este dispositivo el ${App.fecha(estadoCatalogo.copiaLocal)}. `,
      App.el("button", { type: "button", class: "btn btn-link btn-sm p-0", onclick: cargarLibros }, "Reintentar"));
  }

  // Catálogo totalmente vacío -> se muestra la sección del HTML
  if (vacio) vacio.hidden = estadoCatalogo.libros.length > 0;

  if (visibles.length === 0 && estadoCatalogo.libros.length > 0) {
    contenedor.replaceChildren(
      App.el("p", { class: "col-12 text-center py-5 text-muted",
        text: estadoCatalogo.soloFavoritos && estadoCatalogo.favoritos.size === 0
          ? "Aún no tienes favoritos. Toca el ♥ de un libro para guardarlo en este dispositivo."
          : "Ningún libro coincide con el filtro." })
    );
    return;
  }

  contenedor.replaceChildren(...visibles.map(crearTarjetaLibro));
}

/* ---------- PLANTILLA DE UNA TARJETA ---------- */
function crearTarjetaLibro(libro) {
  const esAdmin = App.usuario()?.rol === "admin";
  const agotado = libro.Stock <= 0;
  const enCarrito = estadoCatalogo.carrito.find(i => i.LibroId === libro.Id);

  const cantidad = App.el("input", {
    type: "number", value: 1, min: 1, max: Math.min(5, Math.max(libro.Stock, 1)),
    "aria-label": `Cantidad de ${libro.Titulo}`, style: "width:70px", disabled: agotado
  });

  const botonComprar = App.el("button", {
    class: "btn-comprar", type: "button", disabled: agotado,
    onclick: e => agregarAlCarrito(libro, Number(cantidad.value), e.currentTarget)
  }, [App.icono("bag-plus"), agotado ? " Agotado" : " Agregar al carrito"]);

  const botonFavorito = App.el("button", {
    type: "button", class: "btn btn-light btn-sm rounded-circle shadow-sm",
    style: "position:absolute;top:12px;right:12px;z-index:3;width:36px;height:36px;padding:0",
    onclick: e => alternarFavorito(libro, e.currentTarget)
  });
  pintarCorazon(botonFavorito, estadoCatalogo.favoritos.has(libro.Id));

  // Ficha con datos de un servicio externo (openLibrary.js)
  const botonFicha = App.el("button", {
    class: "btn btn-outline-secondary btn-sm w-100", type: "button",
    onclick: () => OpenLibrary.mostrarFicha(libro)
  }, [App.icono("info-circle"), " Ver ficha"]);

  const botonesAdmin = esAdmin
    ? App.el("div", { class: "d-flex gap-2" }, [
        App.el("button", {
          class: "btn btn-warning btn-sm flex-fill", type: "button",
          onclick: () => editarLibro(libro)
        }, [App.icono("pencil-square"), " Editar"]),
        App.el("button", {
          class: "btn btn-danger btn-sm flex-fill", type: "button",
          onclick: e => eliminarLibro(libro, e.currentTarget.closest("[data-libro]"))
        }, [App.icono("trash"), " Eliminar"])
      ])
    : null;

  return App.el("div", { class: "col-md-3 col-sm-6", dataset: { libro: libro.Id } },
    App.el("article", { class: "libro-card" }, [
      libro.Stock > 0 && libro.Stock < 5 ? App.el("span", { class: "libro-etiqueta", text: "POCAS PIEZAS" }) : null,
      botonFavorito,
      App.el("div", { class: "libro-portada", style: "cursor:pointer", title: "Ver ficha del libro",
                      onclick: () => OpenLibrary.mostrarFicha(libro) },
        App.portada(libro.Imagen, libro.Titulo)),
      App.el("div", { class: "libro-info" }, [
        App.el("h3", { class: "libro-titulo", text: libro.Titulo }),
        App.el("p", { class: "libro-autor", text: libro.Autor || "Autor desconocido" }),
        App.el("div", { class: "libro-precio" }, [App.moneda(libro.Precio), " ", App.el("span", { class: "libro-moneda", text: "MXN" })]),
        agotado
          ? App.el("span", { class: "libro-agotado" }, [App.icono("x-circle"), " Agotado"])
          : App.el("span", { class: "libro-disponibilidad", "data-stock": "" },
              [App.icono("check-circle"), ` ${libro.Stock} disponibles`]),
        enCarrito
          ? App.el("small", { class: "text-muted d-block mb-2", "data-en-carrito": "", text: `En tu carrito: ${enCarrito.Cantidad}` })
          : App.el("small", { class: "text-muted d-block mb-2", "data-en-carrito": "" }),
        App.el("div", { class: "libro-acciones mt-auto d-flex flex-column gap-2" }, [
          App.el("label", { class: "small text-muted" }, ["Cantidad ", cantidad]),
          botonComprar,
          botonFicha,
          botonesAdmin
        ])
      ])
    ])
  );
}

/* ---------- AGREGAR AL CARRITO (sin recargar) ---------- */
async function agregarAlCarrito(libro, cantidad, boton) {
  const usuario = App.usuario();
  const existente = estadoCatalogo.carrito.find(i => i.LibroId === libro.Id);
  const nuevaCantidad = (existente?.Cantidad || 0) + cantidad;

  if (!cantidad || cantidad < 1) return App.toast("Cantidad inválida", "error");
  if (nuevaCantidad > 5) return App.toast("Máximo 5 piezas por libro en el carrito", "error");
  if (nuevaCantidad > libro.Stock) return App.toast(`Solo hay ${libro.Stock} piezas disponibles`, "error");

  const textoOriginal = [...boton.childNodes];
  boton.disabled = true;
  boton.replaceChildren(App.el("span", { class: "spinner-border spinner-border-sm" }), " Agregando…");

  try {
    // Sin conexión, o el libro ya está en una operación pendiente -> directo a la cola
    if (!navigator.onLine || existente?.pendiente) {
      await guardarAgregarSinConexion(libro, cantidad, boton, nuevaCantidad);
      boton.replaceChildren(...textoOriginal); boton.disabled = false;
      return;
    }

    if (existente) {
      // Si el libro ya está en el carrito, solo se actualiza la cantidad
      await App.api(`/carrito/${existente.Id}`, {
        method: "PUT",
        body: { UserId: usuario.id, LibroId: libro.Id, Cantidad: nuevaCantidad, Precio: libro.Precio }
      });
    } else {
      await App.api("/carrito", {
        method: "POST",
        body: { UserId: usuario.id, LibroId: libro.Id, Cantidad: cantidad, Precio: libro.Precio }
      });
    }

    // Se vuelve a consultar el carrito para tener los Id reales
    estadoCatalogo.carrito = await App.aplicarPendientesCarrito(await App.api(`/carrito/usuario/${usuario.id}`) || []);
    const total = estadoCatalogo.carrito.reduce((s, i) => s + i.Cantidad, 0);
    App.actualizarBadge(total);

    // Se actualiza solo esta tarjeta
    const nota = boton.closest(".libro-card").querySelector("[data-en-carrito]");
    nota.textContent = `En tu carrito: ${nuevaCantidad}`;

    App.toast(`"${libro.Titulo}" se agregó al carrito`, "ok");
    window.Dispositivo?.vibrar(50);   // confirmación táctil en celulares
    boton.replaceChildren(App.icono("check2"), " Agregado");
    setTimeout(() => { boton.replaceChildren(...textoOriginal); boton.disabled = false; }, 1200);
  } catch (error) {
    console.error("Error al agregar:", error);
    if (error.sinConexion) {
      // Se perdió la conexión durante la petición: se guarda para después
      try { await guardarAgregarSinConexion(libro, cantidad, boton, nuevaCantidad); }
      catch { App.toast("No se pudo guardar la operación", "error"); }
    } else {
      App.toast(error.message || "No se pudo agregar el libro", "error");
    }
    boton.replaceChildren(...textoOriginal);
    boton.disabled = false;
  }
}

/* Guarda "agregar al carrito" en la cola local (IndexedDB) y actualiza la vista */
async function guardarAgregarSinConexion(libro, cantidad, boton, nuevaCantidad) {
  await App.encolar({
    tipo: "agregarCarrito", libroId: libro.Id, cantidad,
    precio: libro.Precio, titulo: libro.Titulo, imagen: libro.Imagen
  });

  // Estado local: se suma la cantidad o se crea un renglón temporal
  const existente = estadoCatalogo.carrito.find(i => i.LibroId === libro.Id);
  if (existente) { existente.Cantidad = nuevaCantidad; existente.pendiente = true; }
  else estadoCatalogo.carrito.push({ Id: `tmp-${libro.Id}`, LibroId: libro.Id, Cantidad: cantidad,
                                     Precio: libro.Precio, Titulo: libro.Titulo, Imagen: libro.Imagen, pendiente: true });

  App.actualizarBadge(estadoCatalogo.carrito.reduce((s, i) => s + i.Cantidad, 0));
  boton.closest(".libro-card").querySelector("[data-en-carrito]").textContent =
    `En tu carrito: ${nuevaCantidad} (pendiente de sincronizar)`;
  App.toast(`Sin conexión: "${libro.Titulo}" se agregará al carrito cuando vuelva el internet`);
}

/* ---------- ELIMINAR LIBRO (solo admin) ---------- */
async function eliminarLibro(libro, tarjeta) {
  if (App.usuario()?.rol !== "admin") return App.toast("No tienes permiso", "error");
  if (!confirm(`¿Eliminar "${libro.Titulo}" del catálogo?`)) return;

  try {
    await App.api(`/libro/${libro.Id}`, { method: "DELETE" });
    estadoCatalogo.libros = estadoCatalogo.libros.filter(l => l.Id !== libro.Id);
    await App.quitarConAnimacion(tarjeta);   // se quita del DOM sin recargar
    renderCatalogo();
    App.toast("Libro eliminado", "ok");
  } catch (error) {
    console.error("Error al eliminar:", error);
    App.toast(error.message || "No se pudo eliminar el libro", "error"); // mensaje del servidor (403, 404, 409…)
  }
}

/* ---------- MODIFICAR LIBRO (solo admin)  PUT /api/libro/{id} ---------- */
function editarLibro(libro) {
  const { el } = App;
  const campo = (etiqueta, input) => el("div", { class: "mb-3" }, [
    el("label", { class: "form-label small text-muted", text: etiqueta }), input
  ]);

  const titulo = el("input", { class: "form-control", value: libro.Titulo, required: true, maxlength: 150 });
  const autor  = el("input", { class: "form-control", value: libro.Autor, required: true, maxlength: 150 });
  const precio = el("input", { class: "form-control", type: "number", min: "0.01", step: "0.01", value: libro.Precio, required: true });
  const stock  = el("input", { class: "form-control", type: "number", min: "0", step: "1", value: libro.Stock, required: true });
  const archivo = el("input", { class: "form-control", type: "file", accept: "image/jpeg,image/png,image/webp" });
  const vista = App.portada(libro.Imagen, libro.Titulo);
  vista.style.cssText = "width:110px;height:150px;object-fit:contain;background:#F5F2EA;border-radius:8px";
  archivo.addEventListener("change", () => {
    if (archivo.files[0]) vista.src = URL.createObjectURL(archivo.files[0]);
  });
  const error = el("p", { class: "text-danger small mb-0", role: "alert" });

  const guardar = el("button", { type: "submit", class: "btn btn-dark", form: "formEditarLibro" }, "Guardar cambios");

  const form = el("form", { id: "formEditarLibro", novalidate: true }, [
    el("div", { class: "row" }, [
      el("div", { class: "col-sm-8" }, [
        campo("Título", titulo), campo("Autor", autor),
        el("div", { class: "row" }, [
          el("div", { class: "col-6" }, campo("Precio (MXN)", precio)),
          el("div", { class: "col-6" }, campo("Stock", stock))
        ])
      ]),
      el("div", { class: "col-sm-4 text-center" }, [vista, el("small", { class: "d-block text-muted mt-2", text: "Portada actual" })])
    ]),
    campo("Cambiar portada (opcional)", archivo),
    error
  ]);

  const ventana = App.modal({
    titulo: "Editar libro",
    cuerpo: form,
    pie: [el("button", { type: "button", class: "btn btn-outline-secondary", "data-bs-dismiss": "modal" }, "Cancelar"), guardar]
  });

  form.addEventListener("submit", async e => {
    e.preventDefault();
    error.textContent = "";

    const datos = {
      Titulo: titulo.value.trim(),
      Autor: autor.value.trim(),
      Precio: parseFloat(precio.value),
      Stock: parseInt(stock.value, 10),
      Imagen: libro.Imagen
    };
    if (!datos.Titulo || !datos.Autor) { error.textContent = "Título y autor son obligatorios"; return; }
    if (!(datos.Precio > 0)) { error.textContent = "El precio debe ser mayor a 0"; return; }
    if (!Number.isInteger(datos.Stock) || datos.Stock < 0) { error.textContent = "El stock debe ser un entero mayor o igual a 0"; return; }

    guardar.disabled = true;
    guardar.textContent = "Guardando…";
    try {
      if (archivo.files[0]) datos.Imagen = await App.subirImagen(archivo.files[0]);

      // El servidor responde con el libro ya actualizado
      const actualizado = await App.api(`/libro/${libro.Id}`, { method: "PUT", body: datos });

      // Se actualiza el estado local y SOLO la tarjeta modificada
      const i = estadoCatalogo.libros.findIndex(l => l.Id === libro.Id);
      if (i >= 0) estadoCatalogo.libros[i] = actualizado;
      document.querySelector(`[data-libro="${libro.Id}"]`)?.replaceWith(crearTarjetaLibro(actualizado));
      LocalDB.guardarCatalogo(estadoCatalogo.libros).catch(() => {});

      ventana.cerrar();
      App.toast(`"${actualizado.Titulo}" se actualizó`, "ok");
    } catch (err) {
      console.error("Error al editar:", err);
      error.textContent = err.message || "No se pudo guardar";
      guardar.disabled = false;
      guardar.textContent = "Guardar cambios";
    }
  });
}

/* ---------- INICIO ---------- */
document.addEventListener("DOMContentLoaded", () => {
  if (App.requiereSesion()) cargarLibros();
});

// Al sincronizar la cola se recarga el catálogo para tener stock y carrito reales
window.addEventListener("fantasy:sincronizado", () => cargarLibros());
