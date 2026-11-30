/* =====================================================================
   historial.js  —  Historial de compras generado del lado del cliente
   - Consulta la API de forma asíncrona
   - Agrupa las filas por pedido y construye una tarjeta por pedido
   - Permite ordenar y expandir pedidos sin recargar la página
   ===================================================================== */

let pedidosHistorial = [];
let ordenHistorial = "recientes";

/* Agrupa las filas que regresa la API (una por libro) en pedidos */
function agruparPedidos(filas) {
  const mapa = new Map();
  filas.forEach(f => {
    if (!mapa.has(f.Id)) {
      mapa.set(f.Id, { id: f.Id, fecha: f.Fecha, cliente: f.Usuario, total: Number(f.Total) || 0, productos: [] });
    }
    mapa.get(f.Id).productos.push({ titulo: f.Titulo, cantidad: f.Cantidad, precio: f.Precio });
  });
  // Si el total no viene en la respuesta, se calcula
  mapa.forEach(p => {
    if (!p.total) p.total = p.productos.reduce((s, x) => s + x.precio * x.cantidad, 0);
  });
  return [...mapa.values()];
}

async function cargarHistorial() {
  const lista = document.getElementById("listaHistorial");
  const vacio = document.getElementById("historialVacio");
  const usuario = App.usuario();
  App.skeleton(lista, 3, "", true);

  try {
    const filas = await App.api(`/historialcar/usuario/${usuario.id}`) || [];
    pedidosHistorial = agruparPedidos(filas);

    if (pedidosHistorial.length === 0) {
      lista.replaceChildren();
      vacio.hidden = false;
      return;
    }
    vacio.hidden = true;
    renderHistorial();
  } catch (error) {
    console.error("Error al cargar historial:", error);
    lista.replaceChildren(
      App.el("div", { class: "text-center py-5" }, [
        App.el("p", { text: "No pudimos cargar tu historial." }),
        App.el("button", { class: "historial-btn-explorar", onclick: cargarHistorial },
          [App.icono("arrow-clockwise"), " Reintentar"])
      ])
    );
  }
}

function crearBarraHistorial() {
  const lista = document.getElementById("listaHistorial");
  let barra = document.getElementById("barraHistorial");
  if (!barra) {
    barra = App.el("div", { id: "barraHistorial", class: "app-barra" });
    lista.before(barra);
  }
  const gastado = pedidosHistorial.reduce((s, p) => s + p.total, 0);
  const libros = pedidosHistorial.reduce((s, p) => s + p.productos.reduce((a, x) => a + x.cantidad, 0), 0);

  barra.replaceChildren(
    App.el("select", {
      "aria-label": "Ordenar pedidos",
      onchange: e => { ordenHistorial = e.target.value; renderHistorial(); }
    }, [
      App.el("option", { value: "recientes", text: "Más recientes primero", selected: ordenHistorial === "recientes" }),
      App.el("option", { value: "antiguos", text: "Más antiguos primero", selected: ordenHistorial === "antiguos" }),
      App.el("option", { value: "total", text: "Mayor importe", selected: ordenHistorial === "total" })
    ]),
    App.el("span", { class: "app-contador",
      text: `${pedidosHistorial.length} pedidos · ${libros} libros · ${App.moneda(gastado)} en total` })
  );
}

function renderHistorial() {
  crearBarraHistorial();
  const orden = {
    recientes: (a, b) => new Date(b.fecha) - new Date(a.fecha),
    antiguos: (a, b) => new Date(a.fecha) - new Date(b.fecha),
    total: (a, b) => b.total - a.total
  };
  const lista = document.getElementById("listaHistorial");
  lista.replaceChildren(...[...pedidosHistorial].sort(orden[ordenHistorial]).map(crearPedido));
}

function crearPedido(pedido) {
  const productos = App.el("div", { class: "pedido-productos" },
    pedido.productos.map(p =>
      App.el("div", { class: "pedido-producto" }, [
        App.el("div", { class: "pedido-producto-info" }, [
          App.el("h4", { text: p.titulo }),
          App.el("p", { class: "pedido-cantidad", text: `Cantidad: ${p.cantidad}` })
        ]),
        App.el("span", { class: "pedido-precio", text: App.moneda(p.precio * p.cantidad) })
      ])
    )
  );

  const cuerpo = App.el("div", { class: "pedido-body" }, productos);

  // Botón para mostrar / ocultar el detalle sin recargar
  const toggle = App.el("button", {
    type: "button", class: "btn btn-link p-0 small", "aria-expanded": "true",
    onclick: e => {
      const abierto = !cuerpo.hidden;
      cuerpo.hidden = abierto;
      e.currentTarget.setAttribute("aria-expanded", String(!abierto));
      e.currentTarget.textContent = abierto ? "Ver detalle" : "Ocultar detalle";
    }
  }, "Ocultar detalle");

  return App.el("article", { class: "pedido-card" }, [
    App.el("header", { class: "pedido-header" }, [
      App.el("div", { class: "pedido-identificacion" }, [
        App.el("div", { class: "pedido-icono" }, App.icono("receipt")),
        App.el("div", {}, [App.el("small", { text: "Pedido" }), App.el("strong", { text: `#${pedido.id}` })])
      ]),
      App.el("div", { class: "pedido-fecha" }, [
        App.el("small", { text: "Fecha" }), App.el("span", { text: App.fecha(pedido.fecha) })
      ])
    ]),
    cuerpo,
    App.el("footer", { class: "pedido-footer" }, [
      App.el("span", { class: "pedido-estado" }, [App.icono("check-circle"), " Completado"]),
      toggle,
      App.el("div", { class: "pedido-total" }, [
        App.el("small", { text: "Total" }),
        App.el("strong", { text: App.moneda(pedido.total) })
      ])
    ])
  ]);
}

document.addEventListener("DOMContentLoaded", () => {
  if (App.requiereSesion()) cargarHistorial();
});
