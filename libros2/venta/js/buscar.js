/* =====================================================================
   buscar.js  —  Búsqueda en vivo del lado del cliente
   - La primera búsqueda consulta la API; después se usa la copia en memoria
   - Los resultados se generan con JavaScript mientras el usuario escribe
   - buscarUI.js llama a buscarLibro() al enviar el formulario
   - Las búsquedas recientes se guardan en LocalStorage y el catálogo
     se recupera de IndexedDB si no hay conexión (localDB.js)
   ===================================================================== */

let cacheLibros = null;      // libros ya descargados
let temporizadorBusqueda;    // para el "debounce" al escribir

async function obtenerLibros() {
  if (cacheLibros) return cacheLibros;
  try {
    cacheLibros = await App.api("/libro") || [];
    LocalDB.guardarCatalogo(cacheLibros).catch(() => {});
  } catch (error) {
    // Sin conexión: se usa la copia guardada en el dispositivo
    const copia = await LocalDB.obtenerCatalogo();
    if (!copia.libros.length) throw error;
    cacheLibros = copia.libros;
    App.toast(`Sin conexión: resultados del catálogo guardado el ${App.fecha(copia.fecha)}`, "error");
  }
  return cacheLibros;
}

/* ---------- BÚSQUEDAS RECIENTES (LocalStorage) ---------- */
function renderBusquedasRecientes() {
  const usuarioId = App.usuario().id;
  const recientes = LocalDB.obtenerBusquedas(usuarioId);

  let caja = document.getElementById("busquedasRecientes");
  if (!caja) {
    caja = App.el("div", { id: "busquedasRecientes", class: "buscar-sugerencias mt-2" });
    const ancla = document.querySelector(".buscar-sugerencias") || document.getElementById("formBuscarLibro");
    ancla.after(caja);
  }

  if (recientes.length === 0) { caja.hidden = true; return; }
  caja.hidden = false;

  caja.replaceChildren(
    App.el("span", {}, [App.icono("clock-history"), " Recientes:"]),
    ...recientes.map(b => App.el("button", {
      type: "button", class: "sugerencia", title: `Buscado el ${App.fecha(b.fecha)}`,
      dataset: { busqueda: b.texto },
      onclick: e => {
        // buscarUI.js también escucha los botones .sugerencia; se evita la doble búsqueda
        e.stopImmediatePropagation();
        const input = document.getElementById("busqueda");
        input.value = b.texto;
        document.getElementById("formBuscarLibro").requestSubmit();
      }
    }, b.texto)),
    App.el("button", {
      type: "button", class: "btn btn-link btn-sm", "aria-label": "Borrar búsquedas recientes",
      onclick: () => { LocalDB.borrarBusquedas(usuarioId); renderBusquedasRecientes(); }
    }, "Borrar")
  );
}

/* Resalta en el texto la parte que coincide con la búsqueda */
function resaltar(texto, busqueda) {
  texto = texto || "";
  const i = texto.toLowerCase().indexOf(busqueda);
  if (!busqueda || i < 0) return [texto];
  return [
    texto.slice(0, i),
    App.el("mark", { class: "app-resaltado", text: texto.slice(i, i + busqueda.length) }),
    texto.slice(i + busqueda.length)
  ];
}

function crearResultado(libro, busqueda) {
  const agotado = libro.Stock <= 0;
  return App.el("article", { class: "resultado-libro" }, [
    App.portada(libro.Imagen, libro.Titulo),
    App.el("h3", {}, resaltar(libro.Titulo, busqueda)),
    App.el("p", { class: "autor" }, resaltar(libro.Autor, busqueda)),
    App.el("p", { class: "precio", text: App.moneda(libro.Precio) }),
    App.el("p", { class: agotado ? "text-danger small" : "text-success small",
                  text: agotado ? "Agotado" : `${libro.Stock} disponibles` }),
    App.el("button", {
      class: "btn-comprar", type: "button", disabled: agotado,
      onclick: e => agregarDesdeBusqueda(libro, e.currentTarget)
    }, [App.icono("bag-plus"), " Agregar al carrito"])
  ]);
}

async function buscarLibro() {
  const texto = document.getElementById("busqueda").value.trim().toLowerCase();
  const resultado = document.getElementById("resultado");
  const estado = document.getElementById("estadoBusqueda");
  if (!texto) return;

  if (!cacheLibros) App.skeleton(resultado, 4, "", false);

  const libros = await obtenerLibros();
  const filtrados = libros.filter(l =>
    (l.Titulo || "").toLowerCase().includes(texto) ||
    (l.Autor || "").toLowerCase().includes(texto)
  );

  if (filtrados.length === 0) {
    estado.textContent = `Sin resultados para "${texto}"`;
    resultado.replaceChildren(
      App.el("div", { class: "buscar-estado-vacio" }, [
        App.el("div", { class: "estado-icono" }, App.icono("emoji-frown")),
        App.el("h3", { text: "No encontramos coincidencias" }),
        App.el("p", { text: "Prueba con otro título o con el nombre del autor." })
      ])
    );
    return;
  }

  estado.textContent = `${filtrados.length} resultado${filtrados.length === 1 ? "" : "s"} para "${texto}"`;
  resultado.replaceChildren(...filtrados.map(l => crearResultado(l, texto)));
}

async function agregarDesdeBusqueda(libro, boton) {
  const usuario = App.usuario();
  boton.disabled = true;
  try {
    const carrito = await App.api(`/carrito/usuario/${usuario.id}`) || [];
    const existente = carrito.find(i => i.LibroId === libro.Id);
    const nueva = (existente?.Cantidad || 0) + 1;

    if (nueva > 5 || nueva > libro.Stock) {
      App.toast("Ya tienes el máximo disponible de este libro", "error");
      return;
    }

    if (existente) {
      await App.api(`/carrito/${existente.Id}`, { method: "PUT", body: { ...existente, Cantidad: nueva } });
    } else {
      await App.api("/carrito", { method: "POST",
        body: { UserId: usuario.id, LibroId: libro.Id, Cantidad: 1, Precio: libro.Precio } });
    }
    App.toast(`"${libro.Titulo}" se agregó al carrito`, "ok");
    App.refrescarBadge();
  } catch (error) {
    console.error(error);
    App.toast("No se pudo agregar el libro", "error");
  } finally {
    boton.disabled = false;
  }
}

/* Búsqueda en vivo: se ejecuta 300 ms después de dejar de escribir */
document.addEventListener("DOMContentLoaded", () => {
  if (!App.requiereSesion()) return;
  const input = document.getElementById("busqueda");

  // Recupera las búsquedas guardadas en sesiones anteriores
  renderBusquedasRecientes();

  // Solo se guarda lo que el usuario confirma (Enter / botón Buscar / sugerencia)
  document.getElementById("formBuscarLibro").addEventListener("submit", () => {
    LocalDB.guardarBusqueda(App.usuario().id, input.value);
    renderBusquedasRecientes();
  });
  input.addEventListener("input", () => {
    clearTimeout(temporizadorBusqueda);
    if (input.value.trim().length < 2) return;
    temporizadorBusqueda = setTimeout(() => {
      buscarLibro().catch(err => {
        console.error(err);
        App.toast("No fue posible consultar los libros", "error");
      });
    }, 300);
  });
});
