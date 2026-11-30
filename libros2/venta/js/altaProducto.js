/* =====================================================================
   altaProducto.js  —  Alta de libros con subida de portada
   Flujo:
     1) Se sube la imagen al servidor  -> POST /api/libro/imagen (FormData)
     2) El servidor la guarda en /uploads y responde con su ruta
     3) Se registra el libro con esa ruta -> POST /api/libro (JSON)
   La vista previa la maneja vistaPreviaLibro.js
   ===================================================================== */

const MAX_BYTES_IMAGEN = 3 * 1024 * 1024;

// La subida (POST /api/libro/imagen) está en core.js -> App.subirImagen()
const subirPortada = archivo => App.subirImagen(archivo);

function validarFormularioLibro({ titulo, autor, precio, stock }, archivo) {
  if (!titulo) return "Escribe el título del libro";
  if (!autor) return "Escribe el nombre del autor";
  if (!Number.isFinite(precio) || precio <= 0) return "El precio debe ser mayor a 0";
  if (!Number.isInteger(stock) || stock < 0) return "El stock debe ser un número entero";
  if (!archivo) return "Selecciona la portada del libro";
  if (!["image/jpeg", "image/png", "image/webp"].includes(archivo.type)) return "La portada debe ser JPG, PNG o WEBP";
  if (archivo.size > MAX_BYTES_IMAGEN) return "La portada debe pesar menos de 3 MB";
  return null;
}

async function guardarLibro(evento) {
  evento.preventDefault();

  if (App.usuario()?.rol !== "admin") {
    mostrarModal("No tienes permiso para dar de alta libros.");
    return;
  }

  const form = evento.currentTarget;
  const boton = form.querySelector('button[type="submit"]');
  const archivo = document.getElementById("imagen").files[0];
  const libro = {
    titulo: document.getElementById("titulo").value.trim(),
    autor: document.getElementById("autor").value.trim(),
    precio: parseFloat(document.getElementById("precio").value),
    stock: parseInt(document.getElementById("stock").value, 10)
  };

  const error = validarFormularioLibro(libro, archivo);
  if (error) { mostrarModal(error); return; }

  const contenidoBoton = boton ? [...boton.childNodes] : [];
  if (boton) {
    boton.disabled = true;
    boton.replaceChildren(App.el("span", { class: "spinner-border spinner-border-sm" }), " Subiendo portada…");
  }

  try {
    // 1) Subir imagen
    const ruta = await subirPortada(archivo);

    // 2) Guardar libro con la ruta de la imagen
    if (boton) boton.lastChild.textContent = " Guardando libro…";
    await App.api("/libro", {
      method: "POST",
      body: { Titulo: libro.titulo, Autor: libro.autor, Precio: libro.precio, Stock: libro.stock, Imagen: ruta }
    });

    mostrarModal(`"${libro.titulo}" se registró correctamente.`);
    form.reset(); // vistaPreviaLibro.js limpia la vista previa
  } catch (err) {
    console.error("Error al registrar:", err);
    mostrarModal(err.message || "Error al registrar el libro");
  } finally {
    if (boton) { boton.replaceChildren(...contenidoBoton); boton.disabled = false; }
  }
}

function mostrarModal(mensaje) {
  document.getElementById("textoModal").textContent = mensaje;
  document.getElementById("modalMensaje").style.display = "flex";
}

function cerrarModal() {
  document.getElementById("modalMensaje").style.display = "none";
}

document.addEventListener("DOMContentLoaded", () => {
  if (!App.requiereSesion()) return;
  if (App.usuario()?.rol !== "admin") {
    window.location.href = "catalogo.html";
    return;
  }
  document.getElementById("formAltaProducto").addEventListener("submit", guardarLibro);
});
