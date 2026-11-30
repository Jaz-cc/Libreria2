
document.addEventListener("DOMContentLoaded", () => {

    const adminBtn =
        document.getElementById("adminBtn");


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
    // VALIDAR ROL
    // =========================================

    if (usuario && usuario.rol === "admin") {

        adminBtn.hidden = false;

        adminBtn.innerHTML = `

            <a class="nav-link" href="altaLibro.html">

                <i class="bi bi-journal-plus"></i>

                Alta Libro

            </a>

        `;

    } else {

        adminBtn.hidden = true;

    }

});
