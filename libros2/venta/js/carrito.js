/* =====================================================================
   carrito.js  —  Carrito y pago generados del lado del cliente
   Se usa en carrito.html (lista editable) y en pago.html (resumen).
   - Los datos llegan por fetch (asíncrono)
   - Cantidades, subtotales y total se actualizan al instante, sin recargar
   ===================================================================== */

let itemsCarrito = [];                 // estado local del carrito
const temporizadoresCantidad = {};     // agrupa clics rápidos en +/- en una sola petición
const MAX_POR_LIBRO = 5;

/* ======================= CARGA ======================= */
async function obtenerCarrito() {
  const usuario = App.usuario();
  const delServidor = await App.api(`/carrito/usuario/${usuario.id}`) || [];
  // Se aplican las operaciones hechas sin conexión que aún no se sincronizan
  itemsCarrito = await App.aplicarPendientesCarrito(delServidor);
  return itemsCarrito;
}

const esTemporal = id => String(id).startsWith("tmp-");

/* Guarda en la cola local un cambio hecho sin conexión */
async function guardarCambioSinConexion(item, tipo) {
  const usuarioId = App.usuario().id;

  if (esTemporal(item.Id)) {
    // El renglón aún no existe en el servidor: se reemplaza su operación "agregar"
    await LocalDB.eliminarPendientesSi(usuarioId, op => op.tipo === "agregarCarrito" && op.libroId === item.LibroId);
    if (tipo === "cantidad") {
      await App.encolar({ tipo: "agregarCarrito", libroId: item.LibroId, cantidad: item.Cantidad,
                          precio: item.Precio, titulo: item.Titulo, imagen: item.Imagen });
    }
  } else if (tipo === "cantidad") {
    // Solo cuenta la última cantidad elegida
    await LocalDB.eliminarPendientesSi(usuarioId, op => op.tipo === "cantidadCarrito" && op.itemId === item.Id);
    await App.encolar({ tipo: "cantidadCarrito", itemId: item.Id, libroId: item.LibroId,
                        cantidad: item.Cantidad, precio: item.Precio });
  } else {
    await LocalDB.eliminarPendientesSi(usuarioId, op => op.itemId === item.Id ||
                                       (op.tipo === "agregarCarrito" && op.libroId === item.LibroId));
    await App.encolar({ tipo: "eliminarCarrito", itemId: item.Id, libroId: item.LibroId });
  }
  App.actualizarIndicador();
}

const calcularTotal = () => itemsCarrito.reduce((s, i) => s + i.Precio * i.Cantidad, 0);
const contarPiezas  = () => itemsCarrito.reduce((s, i) => s + i.Cantidad, 0);

/* ==================== VISTA: carrito.html ==================== */
async function cargarCarrito() {
  const lista = document.getElementById("listaCarrito");
  if (!lista) return;
  App.skeleton(lista, 3, "", true);

  try {
    await obtenerCarrito();
    renderCarrito();
  } catch (error) {
    console.error("Error al cargar carrito:", error);
    lista.replaceChildren(
      App.el("div", { class: "carrito-vacio" }, [
        App.el("h3", { text: "No pudimos cargar tu carrito" }),
        App.el("button", { class: "btn-explorar-libros", onclick: cargarCarrito },
          [App.icono("arrow-clockwise"), " Reintentar"])
      ])
    );
  }
}

function renderCarrito() {
  const lista = document.getElementById("listaCarrito");
  if (itemsCarrito.length === 0) {
    lista.replaceChildren(crearCarritoVacio());
  } else {
    lista.replaceChildren(...itemsCarrito.map(crearItemCarrito));
  }
  actualizarResumen();
}

function crearCarritoVacio() {
  return App.el("div", { class: "carrito-vacio" }, [
    App.el("div", { class: "carrito-vacio-icono" }, App.icono("bag")),
    App.el("h3", { text: "Tu carrito está vacío" }),
    App.el("p", { text: "Todavía no has agregado libros. Descubre nuevas historias y comienza tu próxima aventura." }),
    App.el("a", { href: "catalogo.html", class: "btn-explorar-libros" }, [App.icono("book"), " Explorar catálogo"])
  ]);
}

function crearItemCarrito(item) {
  const input = App.el("input", {
    type: "number", min: 1, max: MAX_POR_LIBRO, value: item.Cantidad,
    "aria-label": `Cantidad de ${item.Titulo}`,
    onchange: e => cambiarCantidad(item.Id, Number(e.target.value))
  });

  return App.el("div", { class: "carrito-item", dataset: { item: item.Id } }, [
    App.portada(item.Imagen, item.Titulo),
    App.el("div", { class: "carrito-info" }, [
      App.el("h4", { text: item.Titulo }),
      item.pendiente
        ? App.el("span", { class: "badge rounded-pill mb-2", style: "background:#FFF3D6;color:#8A6312",
                           title: "Se hizo sin conexión; se enviará al servidor al recuperar internet" },
            [App.icono("cloud-arrow-up"), " Pendiente de sincronizar"])
        : null,
      App.el("p", { text: `Precio unitario: ${App.moneda(item.Precio)}` }),
      App.el("div", { class: "cantidad-control" }, [
        App.el("button", { type: "button", "aria-label": "Disminuir",
          onclick: () => cambiarCantidad(item.Id, item.Cantidad - 1) }, "−"),
        input,
        App.el("button", { type: "button", "aria-label": "Aumentar",
          onclick: () => cambiarCantidad(item.Id, item.Cantidad + 1) }, "+")
      ])
    ]),
    App.el("div", { class: "text-end" }, [
      App.el("div", { class: "subtotal", "data-subtotal": "", text: App.moneda(item.Precio * item.Cantidad) }),
      App.el("button", { type: "button", class: "btn-eliminar mt-2",
        onclick: e => eliminarItem(item.Id, e.currentTarget.closest(".carrito-item")) },
        [App.icono("trash"), " Eliminar"])
    ])
  ]);
}

/* Actualiza total, contador, badge y botón de compra */
function actualizarResumen() {
  const totalDiv = document.getElementById("totalCarrito");
  if (totalDiv) totalDiv.textContent = App.moneda(calcularTotal());

  const detalle = document.querySelector(".resumen-detalle");
  if (detalle) {
    let cuenta = detalle.querySelector("[data-cuenta]");
    if (!cuenta) { cuenta = App.el("strong", { "data-cuenta": "" }); detalle.append(cuenta); }
    cuenta.textContent = contarPiezas();
  }

  const btn = document.getElementById("btnRealizarCompra");
  if (btn) {
    const vacio = itemsCarrito.length === 0;
    btn.setAttribute("aria-disabled", String(vacio));
    btn.style.pointerEvents = vacio ? "none" : "";
    btn.style.opacity = vacio ? "0.5" : "";
  }

  App.actualizarBadge(contarPiezas());
}

/* ---------- CAMBIAR CANTIDAD (actualización optimista) ---------- */
function cambiarCantidad(id, cantidad) {
  const item = itemsCarrito.find(i => i.Id === id);
  const fila = document.querySelector(`[data-item="${id}"]`);
  if (!item || !fila) return;

  const input = fila.querySelector("input");
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_POR_LIBRO) {
    App.toast(`La cantidad debe estar entre 1 y ${MAX_POR_LIBRO}`, "error");
    input.value = item.Cantidad;
    return;
  }

  const anterior = item.Cantidad;
  item.Cantidad = cantidad;

  // 1) La interfaz cambia de inmediato
  input.value = cantidad;
  fila.querySelector("[data-subtotal]").textContent = App.moneda(item.Precio * cantidad);
  actualizarResumen();

  // 2) Se guarda en el servidor (agrupando clics rápidos)
  clearTimeout(temporizadoresCantidad[id]);
  temporizadoresCantidad[id] = setTimeout(async () => {
    try {
      // Si el renglón tiene cambios sin sincronizar, se respeta el orden de la cola
      if (!navigator.onLine || esTemporal(id) || item.pendiente) {
        await guardarCambioSinConexion(item, "cantidad");
        App.toast("Sin conexión: el cambio se guardará al recuperar internet");
        return;
      }
      await App.api(`/carrito/${id}`, {
        method: "PUT",
        body: { UserId: item.UserId, LibroId: item.LibroId, Cantidad: item.Cantidad, Precio: item.Precio }
      });
    } catch (error) {
      console.error("Error al actualizar cantidad:", error);
      if (error.sinConexion) {
        await guardarCambioSinConexion(item, "cantidad");
        App.toast("Sin conexión: el cambio se guardará al recuperar internet");
        return;
      }
      item.Cantidad = anterior;                     // se revierte si falla
      input.value = anterior;
      fila.querySelector("[data-subtotal]").textContent = App.moneda(item.Precio * anterior);
      actualizarResumen();
      App.toast("No se pudo actualizar la cantidad", "error");
    }
  }, 400);
}

/* ---------- ELIMINAR PRODUCTO ---------- */
async function eliminarItem(id, fila) {
  const item = itemsCarrito.find(i => i.Id === id);
  try {
    if (!navigator.onLine || esTemporal(id) || item?.pendiente) {
      await guardarCambioSinConexion(item, "eliminar");
    } else {
      try {
        await App.api(`/carrito/${id}`, { method: "DELETE" });
      } catch (error) {
        if (!error.sinConexion) throw error;
        await guardarCambioSinConexion(item, "eliminar");
      }
    }
    itemsCarrito = itemsCarrito.filter(i => i.Id !== id);
    await App.quitarConAnimacion(fila);
    if (itemsCarrito.length === 0) renderCarrito(); else actualizarResumen();
    App.toast("Producto eliminado del carrito", "ok");
  } catch (error) {
    console.error("Error al eliminar:", error);
    App.toast("No se pudo eliminar el producto", "error");
  }
}

/* ==================== VISTA: pago.html ==================== */
async function cargarResumen() {
  const contenedor = document.getElementById("resumenPedido");
  const totalDiv = document.getElementById("totalPedido");
  if (!contenedor || !totalDiv) return null;

  App.skeleton(contenedor, 2, "", true);
  try {
    await obtenerCarrito();

    if (itemsCarrito.length === 0) {
      contenedor.replaceChildren(
        App.el("p", { class: "text-muted" }, ["Tu carrito está vacío. ",
          App.el("a", { href: "catalogo.html", text: "Ir al catálogo" })])
      );
    } else {
      contenedor.replaceChildren(...itemsCarrito.map(item =>
        App.el("div", { class: "d-flex align-items-center gap-3 mb-3" }, [
          Object.assign(App.portada(item.Imagen, item.Titulo), { width: 50, style: "height:70px;object-fit:contain" }),
          App.el("div", { class: "flex-grow-1" }, [
            App.el("strong", { class: "d-block", text: item.Titulo }),
            App.el("small", { class: "text-muted", text: `${item.Cantidad} × ${App.moneda(item.Precio)}` })
          ]),
          App.el("span", { text: App.moneda(item.Precio * item.Cantidad) })
        ])
      ));
    }

    // pagoUI.js observa este texto para habilitar/deshabilitar el botón
    totalDiv.textContent = App.moneda(calcularTotal());
    App.actualizarBadge(contarPiezas());
    return { total: calcularTotal(), items: itemsCarrito };
  } catch (error) {
    console.error("Error al cargar resumen:", error);
    contenedor.replaceChildren(App.el("p", { class: "text-danger", text: "No se pudo cargar el resumen." }));
    return null;
  }
}

/* ---------- VALIDACIÓN DEL FORMULARIO DE PAGO ---------- */
function validarPago() {
  const reglas = [
    ["nombreCliente", "errorNombre", v => v.length >= 3, "Escribe el nombre del titular"],
    ["direccionCliente", "errorDireccion", v => v.length >= 5, "Escribe una dirección válida"],
    ["tarjetaCliente", "errorTarjeta", v => /^\d{13,19}$/.test(v), "La tarjeta debe tener entre 13 y 19 dígitos"],
    ["cvvCliente", "errorCvv", v => /^\d{3,4}$/.test(v), "El CVV debe tener 3 o 4 dígitos"]
  ];
  let valido = true;
  for (const [idInput, idError, ok, mensaje] of reglas) {
    const valor = (document.getElementById(idInput)?.value || "").trim();
    const error = document.getElementById(idError);
    const correcto = ok(valor);
    if (error) error.textContent = correcto ? "" : mensaje;   // pagoUI.js marca el campo en rojo
    if (!correcto) valido = false;
  }
  return valido;
}

// Número de compra único: segundos desde 1970 (cabe en un int de SQL hasta 2038).
// El formato anterior (fecha + usuario) se repetía si el usuario compraba dos veces el mismo día.
function generarIdCompra() {
  return Math.floor(Date.now() / 1000);
}

async function actualizarStock(libroId, cantidad) {
  const libro = await App.api(`/libro/${libroId}`);
  if (!libro) return;
  await App.api(`/libro/${libroId}`, {
    method: "PUT",
    body: { ...libro, Stock: Math.max(0, libro.Stock - cantidad) }
  });
}

/* ---------- FLUJO COMPLETO DE COMPRA ---------- */
async function realizarCompra() {
  if (!validarPago()) {
    App.toast("Revisa los datos del formulario", "error");
    return;
  }

  // Pagar requiere conexión: primero se envían las operaciones pendientes
  if (!navigator.onLine) {
    App.toast("Necesitas conexión a internet para completar el pago", "error");
    return;
  }
  const sync = await App.sincronizar();
  if (sync.pendientes > 0) {
    App.toast("Aún hay cambios del carrito sin sincronizar. Intenta de nuevo en un momento.", "error");
    return;
  }

  const boton = document.getElementById("btnConfirmarCompra");
  const contenidoBoton = boton ? [...boton.childNodes] : [];
  if (boton) {
    boton.disabled = true;
    boton.replaceChildren(App.el("span", { class: "spinner-border spinner-border-sm" }), " Procesando…");
  }

  try {
    const resumen = await cargarResumen();
    if (!resumen || resumen.items.length === 0) {
      App.toast("Tu carrito está vacío", "error");
      return;
    }

    const usuario = App.usuario();
    const compraId = generarIdCompra();

    // 1. Registrar venta
    await App.api("/ventas", { method: "POST", body: { CompraId: compraId, UserId: usuario.id, Total: resumen.total } });
    // 2. Descontar stock
    for (const item of resumen.items) await actualizarStock(item.LibroId, item.Cantidad);
    // 3. Vaciar carrito (el trigger lo mueve al historial)
    await App.api(`/carrito/usuario/${usuario.id}?compraId=${compraId}`, { method: "DELETE" });

    App.actualizarBadge(0);
    const pantalla = document.getElementById("pantallaExito");
    const orden = document.getElementById("ordenGenerada");
    if (orden) orden.textContent = `Orden #${compraId} · Total ${App.moneda(resumen.total)}`;
    window.Notificaciones?.compraRealizada(compraId, resumen.total);
    window.Dispositivo?.vibrar([120, 60, 120]);
    if (pantalla) pantalla.style.display = "flex";
    else App.toast("Compra realizada correctamente", "ok");
  } catch (error) {
    console.error("Error al pagar:", error);
    App.toast("No se pudo completar la compra", "error");
  } finally {
    if (boton) { boton.replaceChildren(...contenidoBoton); boton.disabled = false; }
  }
}

function cerrarExito() {
  window.location.href = "historial.html";
}

/* ---------- INICIO SEGÚN LA PÁGINA ---------- */
// Después de sincronizar se recargan los datos con los Id reales del servidor
window.addEventListener("fantasy:sincronizado", () => {
  if (document.getElementById("listaCarrito")) cargarCarrito();
  if (document.getElementById("resumenPedido")) cargarResumen();
});

document.addEventListener("DOMContentLoaded", () => {
  if (!App.requiereSesion()) return;
  if (document.getElementById("listaCarrito")) cargarCarrito();   // carrito.html
  if (document.getElementById("resumenPedido")) cargarResumen();  // pago.html
});
