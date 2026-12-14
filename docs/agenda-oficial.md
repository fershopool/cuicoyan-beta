# Agenda oficial de CDMX en Cuicoyan

Es una selección editorial de anuncios públicos, no una integración oficial con la ciudad. Cuicoyan enlaza la fuente, conserva su crédito y no vende entradas. El catálogo estático revisado es `frontend/src/data/official-calendar.json`: no requiere una cuenta ni escribe en Supabase.

## Incorporar nuevos eventos

1. Consulta la cartelera del recinto o de Cultura CDMX. Conserva el enlace exacto y el día en que lo revisaste. Cuando el sitio ofrezca una descarga oficial iCalendar o JSON, o tengas un HTML público autorizado con JSON-LD, descarga **ese archivo** y ejecuta:
   ```bash
   cd frontend
   npm run agenda:extraer -- /ruta/ficha.ics https://cenart.gob.mx/eventos/nombre-del-evento/
   ```
   La herramienta solo lee el archivo de tu equipo, no navega, no publica ni modifica archivos. Devuelve candidatos pendientes. No considera una descarga individual un feed estable ni expande recurrencias sin que alguien compruebe el horario. Si no hay datos estructurados, revisa la ficha y captura manualmente los hechos básicos.
2. Agrega una fuente con `url`, `credit` y `reviewedOn` (día local de consulta). Usa título, fecha, hora y lugar, y escribe el resumen con tus propias palabras. No republiques imágenes, logotipos, carteles, biografías ni descripciones de terceros sin los derechos correspondientes.
3. Confirma el recinto exacto, su alcaldía y una fuente del recinto. Si hay dos lugares parecidos, no adivines. Deja ese candidato fuera hasta resolverlo. Un pin solo se muestra si se verificaron las coordenadas. Cuando un foro demuestre representación y su perfil esté publicado, agrega su ID público `sb-…` como `communityProfileId` en la sede revisada; nunca vincules por parecido de nombre.
4. En `events` usa una clave estable y agrega solo fechas explícitas a `occurrences` en hora de Ciudad de México. Para un festival con horario diurno, crea una función por día; para uno que cruce medianoche, indica `endDay` y `endTime`. No asumas precio, duración, horario de cada espectáculo ni aforo. Los títulos y momentos idénticos en la misma sede se rechazan; un registro de la comunidad claramente coincidente tiene prioridad en el listado y conserva el enlace a la fuente externa.
5. Valida con `npm run agenda:validar`, abre la vista de eventos y la ficha del recinto, y confirma el enlace antes de desplegar. Una ficha oficial deja de salir en la agenda cuando vence su fecha o han pasado más de 14 días desde la consulta; el enlace directo permanece disponible con el estado visible. Si hay una cancelación confirmada en la fuente, retira la función del catálogo antes de publicar la siguiente versión.

Las fichas externas nunca se presentan como cuentas de organizadores ni habilitan asistencia, comentarios o cobros en nombre del recinto. Un representante de un recinto administrado puede entrar desde su ficha, iniciar sesión con Google, crear su borrador y enviarlo a revisión. La comprobación de representación y la vinculación de fichas siguen siendo editoriales. Una plaza pública no se puede reclamar como foro desde el catálogo. Las rutas con consulta funcionan en GitHub Pages sin app de servidor: `/eventos/?evento=oficial-…` y `/foros/?foro=guia-…`.

### Perfil de fuente: Cartelera CDMX

`/eventos/?fuente=cartelera-cdmx` reúne próximas fechas revisadas con una ficha individual de `cartelera.cdmx.gob.mx`. La palomita enlaza al perfil editorial de Cuicoyan; no acredita al organizador ni representa una cuenta institucional. Para cada función conserva su enlace y crédito originales. Si el portal muestra varias fechas en una sola ficha, comprueba cada fecha en el calendario de la ficha antes de publicarla. La extracción diaria entrega candidatos para revisión; no escribe en producción.
