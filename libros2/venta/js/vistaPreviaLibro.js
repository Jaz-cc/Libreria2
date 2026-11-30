
document.addEventListener("DOMContentLoaded", () => {

    const formulario = document.getElementById("formAltaProducto");

    const titulo = document.getElementById("titulo");
    const autor = document.getElementById("autor");
    const precio = document.getElementById("precio");
    const imagen = document.getElementById("imagen");

    const previewTitulo = document.getElementById("previewTitulo");
    const previewAutor = document.getElementById("previewAutor");
    const previewPrecio = document.getElementById("previewPrecio");
    const previewImagen = document.getElementById("previewImagen");

    const placeholder = document.getElementById("portadaPlaceholder");
    const nombreArchivo = document.getElementById("nombreArchivo");
    const quitarImagen = document.getElementById("quitarImagen");

    let imagenURL = null;


    // =========================================
    // VISTA PREVIA DEL TÍTULO
    // =========================================

    titulo.addEventListener("input", () => {

        previewTitulo.textContent =
            titulo.value.trim() || "Título del libro";

    });


    // =========================================
    // VISTA PREVIA DEL AUTOR
    // =========================================

    autor.addEventListener("input", () => {

        previewAutor.textContent =
            autor.value.trim() || "Nombre del autor";

    });


    // =========================================
    // VISTA PREVIA DEL PRECIO
    // =========================================

    precio.addEventListener("input", () => {

        const valor = Number(precio.value) || 0;

        previewPrecio.textContent =
            valor.toLocaleString("es-MX", {
                style: "currency",
                currency: "MXN"
            }) + " MXN";

    });


    // =========================================
    // VISTA PREVIA DE LA IMAGEN
    // =========================================

    imagen.addEventListener("change", () => {

        const archivo = imagen.files[0];

        if (!archivo) {

            limpiarImagen();
            return;

        }

        const formatosPermitidos = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (!formatosPermitidos.includes(archivo.type)) {

            limpiarImagen();

            alert("Selecciona una imagen JPG, PNG o WEBP.");

            return;

        }

        if (imagenURL) {

            URL.revokeObjectURL(imagenURL);

        }

        imagenURL = URL.createObjectURL(archivo);

        previewImagen.src = imagenURL;
        previewImagen.hidden = false;

        placeholder.hidden = true;
        quitarImagen.hidden = false;

        nombreArchivo.textContent = archivo.name;

    });


    // =========================================
    // ELIMINAR IMAGEN
    // =========================================

    function limpiarImagen() {

        if (imagenURL) {

            URL.revokeObjectURL(imagenURL);

            imagenURL = null;

        }

        imagen.value = "";

        previewImagen.removeAttribute("src");

        previewImagen.hidden = true;

        placeholder.hidden = false;

        quitarImagen.hidden = true;

        nombreArchivo.textContent =
            "Ningún archivo seleccionado";

    }

    quitarImagen.addEventListener("click", limpiarImagen);


    // =========================================
    // LIMPIAR FORMULARIO
    // =========================================

    formulario.addEventListener("reset", () => {

        previewTitulo.textContent = "Título del libro";

        previewAutor.textContent = "Nombre del autor";

        previewPrecio.textContent = "$0.00 MXN";

        limpiarImagen();

    });

});
