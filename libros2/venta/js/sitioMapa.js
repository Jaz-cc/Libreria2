
document.addEventListener("DOMContentLoaded", () => {

    const adminBtn =
        document.getElementById("adminBtn");

    const mapaAdmin =
        document.getElementById("mapaAdmin");

    const mapaCerrarSesion =
        document.getElementById("mapaCerrarSesion");


    // =========================================
    // OBTENER USUARIO
    // =========================================

    function obtenerUsuario() {

        try {

            return JSON.parse(
                localStorage.getItem("usuario")
            );

        } catch (error) {

            console.error(
                "Error al obtener el usuario:",
                error
            );

            return null;

        }

    }


    const usuario = obtenerUsuario();


    // =========================================
    // VALIDAR SESIÓN
    // =========================================

    if (usuario) {

        mapaCerrarSesion.hidden = false;

    } else {

        mapaCerrarSesion.hidden = true;

    }


    // =========================================
    // VALIDAR ROL DE ADMINISTRADOR
    // =========================================

    if (usuario && usuario.rol === "admin") {

        // Mostrar opción en el Navbar

        adminBtn.hidden = false;

        adminBtn.innerHTML = `

            <a class="nav-link" href="altaLibro.html">

                <i class="bi bi-journal-plus"></i>

                Alta Libro

            </a>

        `;


        // Mostrar tarjeta de administración

        mapaAdmin.hidden = false;

    } else {

        // Ocultar opciones administrativas

        adminBtn.hidden = true;

        mapaAdmin.hidden = true;

    }

});
