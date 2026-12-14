# Cuicoyan web | Candidata RC1 · 14 de diciembre de 2026

**Dictamen:** candidata para revisión privada. No publicar ni promover a `main` todavía.

**Base:** `cuicoyan-beta` · `d405bf2597265190845b29c2ea4222d2b83b8152`. La auditoría independiente de Astra 6.3 revisó ese código. No se pudo contrastar con las conversaciones ni con cambios no sincronizados en Claude. No se cambió producción, no se añadieron fichas reales y no se modificó Supabase.

## Cambios de esta candidata

- La navegación pública muestra solo fichas marcadas no demo y aprobadas/publicadas. Inicio, búsqueda, favoritos y mapa admiten catálogos vacíos; el mapa general no dibuja pines inferidos. La agenda acepta el catálogo al llegar, sin bloquear la actualización por el formulario de filtros.
- Agenda y editor usan fechas civiles de Ciudad de México. El domingo sigue en el fin de semana en curso; el lunes cambia a la siguiente ventana. El buscador reconoce fechas y entradas explícitamente gratuitas sin etiquetas de demostración.
- Las fichas inexistentes dejan de quedarse cargando en URLs con barra final. La compilación local apunta al subdirectorio real de Pages y CI lo deriva del nombre del repositorio si no hay configuración explícita.
- Una ficha comunitaria se distingue de una fuente externa; la ficha puede mostrar URL y crédito si el registro ya los aporta. **No hay un nuevo sistema de importación ni campos persistentes de atribución.** La entrada a perfiles enlaza el borrador de privacidad y el teléfono público queda etiquetado como opcional.

## Antes de aprobar un lanzamiento

| Puerta | Evidencia requerida |
| --- | --- |
| Fuente de verdad | Conciliar esta base con el estado de Claude y los cambios locales más recientes. |
| Agenda real | Cargar y verificar una semana de eventos próximos con hora local, ubicación exacta y fuente primaria. No presentar datos sintéticos, actos ya pasados ni una integración institucional no confirmada. |
| Cambios de horario | Una actualización del organizador no debe duplicar la ficha ni dejar que una fuente más antigua sobreescriba la hora aprobada. Guardar fecha, enlace, crédito y versión revisada; aún no hay persistencia estructurada de este flujo. |
| Cuentas y privacidad | En entorno de pruebas y con datos ficticios: Google OAuth, perfil en revisión, publicación, permisos, visibilidad de fotos, corrección y eliminación efectiva. Validar el aviso y el canal de contacto antes de invitar creadores. |
| Publicación | Revisar móvil y escritorio en el host exacto, rutas directas, configuración de catálogo y mecanismo de reversión. Requiere decisión de Nando; no ejecutar el despliegue para probar. |

## Cómo repetir las pruebas

Aplicar el parche sobre una rama propia basada en el commit indicado. Con Node compatible:

```sh
cd frontend
npm test
npm run build
npm run check:links
npm run check:content
VITE_BASE_URL=/ npm run build && npm run preview
```

El modo local sin configuración de Supabase no inicia sesión ni contiene fichas reales. Para comprobar el subdirectorio de Pages, servir la compilación con su prefijo `/cuicoyan-beta/` y usar `404.html` como fallback para fichas dinámicas. La revisión de producción no forma parte de las comprobaciones locales.
