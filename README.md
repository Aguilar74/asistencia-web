# Control de Asistencia (web + Supabase)

Esqueleto web conectado a Supabase (**no contiene datos de miembros** en el repositorio). Todo (miembros, familias, asistencias y usuarios del login) vive en Supabase protegido con RLS.

## Puesta en marcha
1. En Supabase -> SQL Editor, ejecuta el script unificado de estructura y datos iniciales.
2. En Supabase -> Authentication -> Users -> **Add user** (correo + contraseña).
3. Configura `SUPABASE_URL` y `SUPABASE_ANON_KEY` en `config.js`.
4. Publicado en GitHub Pages: `https://aguilar74.github.io/asistencia-web/`
