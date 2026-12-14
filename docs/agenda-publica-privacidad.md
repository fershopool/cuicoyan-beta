# Edición pública sin altas

La compilación de GitHub Pages produce por defecto una agenda estática. No publicar la
configuración de Supabase para este artefacto. `CUICOYAN_EDITION=pilot` existe para crear
una compilación de pruebas separada, no para habilitar públicamente las altas sin validación.

- Se cierran las rutas directas de cuenta, perfil, comunidad, invitación, administración y registro; se eliminan sus accesos en navegación e inicio.
- El cliente ignora la configuración de Supabase en este modo. La CSP de la agenda limita subrecursos a archivos propios y bloquea envíos de formularios; los hipervínculos oficiales siguen siendo navegables. No altera perfiles ni borra datos almacenados.
- Favoritos, preferencias y tema se almacenan en el navegador. La guía de privacidad de navegación describe ese uso y el alojamiento en GitHub Pages sin presentarse como aviso legal de altas.
- La pausa es del sitio y no equivale a desactivar el alta directa en un backend existente. Antes de habilitar el piloto, una persona administradora debe comprobar la configuración de altas de Supabase/OAuth y de cualquier proveedor de formularios, permisos por rol, consentimiento específico para datos públicos, procedimientos y plazos de retención/borrado, acceso a reportes y canal real de atención. Tratar fotos y contactos públicos de creadores como optativos, separados de las credenciales, no como parte obligatoria del registro. Nada de eso se afirma aprobado ni se cambian backend/proveedores con este parche.
