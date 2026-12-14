/* Entrada clásica de Pages: resolver la versión antes de importar su grafo ES completo. */
(() => {
  const entry = document.currentScript;
  const base = new URL(entry.dataset.base, location.origin);
  const releaseId = /^[0-9a-f]{20}$/;
  const initial = { revision: entry.dataset.release, agendaOnly: entry.dataset.agenda === 'true', builtAt: Number(entry.dataset.builtAt) };

  const valid = (mark) => mark && releaseId.test(mark.revision) && Number.isSafeInteger(mark.builtAt) && mark.builtAt > 0;

  async function readRelease() {
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 1500);
    try {
      const manifest = new URL('release.json', base);
      // También cambia la clave del CDN. Cache-Control del navegador por sí solo no siempre basta.
      manifest.searchParams.set('_check', Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
      const response = await fetch(manifest, { cache: 'no-store', credentials: 'same-origin', signal: abort.signal });
      if (!response.ok) return null;
      const value = await response.json();
      return valid(value) ? value : null;
    } catch { return null; }
    finally { clearTimeout(timeout); }
  }

  async function load(mark) {
    // CI sigue generando un solo public/config.js. La revisión cambia su clave, no sus valores.
    const config = new URL('public/config.js', base);
    config.searchParams.set('v', mark.revision);
    window.CUICOYAN_CONFIG = undefined;
    if (mark.agendaOnly !== true) await new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = config.href;
      script.onload = script.onerror = () => resolve();
      document.head.append(script);
    });
    await import(new URL('r/' + mark.revision + '/src/main.js', base).href);
  }

  async function start() {
    const latest = await readRelease();
    const selected = valid(initial) && (!latest || initial.builtAt > latest.builtAt) ? initial : latest;
    if (!selected) throw new Error('No hay revisión válida');
    try { await load(selected); }
    catch (error) {
      const recovery = await readRelease();
      if (!recovery || recovery.revision === selected.revision) throw error;
      await load(recovery);
    }
  }

  // Si un despliegue reemplazó los archivos, evita una pantalla en blanco y deja reintentar.
  void start().catch(() => {
    const target = document.getElementById('app');
    if (!target) return;
    const message = document.createElement('p');
    message.setAttribute('role', 'alert');
    message.textContent = 'No pudimos cargar Cuicoyan. Vuelve a intentar para abrir la versión actual.';
    const link = document.createElement('a');
    link.href = location.href;
    link.textContent = 'Volver a intentar';
    link.addEventListener('click', (event) => { event.preventDefault(); location.reload(); });
    target.replaceChildren(message, link);
  });
})();
