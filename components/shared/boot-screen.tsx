/**
 * Preloader de arranque.
 *
 * IMPORTANTE: el overlay se construye desde un script inline y se cuelga de
 * <html>, FUERA del árbol que React hidrata. Si viviera dentro de <body> como
 * markup de React, retirarlo con JS rompería la reconciliación
 * ("Failed to execute 'insertBefore' on 'Node'") y tumbaría la app.
 *
 * Este componente solo emite <style> y <script>, que nunca se eliminan.
 * El overlay aparece en el primer pintado y se retira cuando la app emite
 * `sigov:ready`, con un tope de seguridad por si algo falla.
 */

const CSS = `
#sigov-boot{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;
  background:#013266;opacity:1;transition:opacity .2s ease-out,visibility .2s ease-out;
  font-family:Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif}
#sigov-boot.sb-hide{opacity:0;visibility:hidden;pointer-events:none}
#sigov-boot .sb-in{display:flex;flex-direction:column;align-items:center;text-align:center}
#sigov-boot .sb-mark{display:grid;place-items:center;width:56px;height:56px;border-radius:4px;background:#fff}
#sigov-boot .sb-word{margin-top:16px;color:#fff;font-weight:700;font-size:28px;line-height:32px}
#sigov-boot .sb-word b{color:#6BB43B;font-weight:700}
#sigov-boot .sb-tag{margin-top:4px;color:rgba(255,255,255,.75);font-size:13px;line-height:16px;font-weight:500}
#sigov-boot .sb-bar{margin-top:28px;width:180px;height:3px;border-radius:2px;overflow:hidden;background:rgba(255,255,255,.15)}
#sigov-boot .sb-bar i{display:block;height:100%;width:40%;border-radius:2px;background:#6BB43B;
  animation:sb-sweep 1.4s ease-in-out infinite}
#sigov-boot .sb-foot{margin-top:24px;color:rgba(255,255,255,.65);font-size:12px;line-height:16px}
@keyframes sb-sweep{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}
@media (prefers-reduced-motion:reduce){#sigov-boot .sb-bar i{animation:none}}
`

const SCRIPT = `(function(){
  if (document.getElementById('sigov-boot')) return;
  var el = document.createElement('div');
  el.id = 'sigov-boot';
  el.setAttribute('aria-hidden','true');
  el.innerHTML =
    '<div class="sb-in">' +
      '<div class="sb-mark">' +
        '<img src="/marca/simbolo-servicon.png" alt="" width="38" height="34"/>' +
      '</div>' +
      '<div class="sb-word">SIGO<b>V</b></div>' +
      '<div class="sb-tag">Gesti\\u00f3n Operativa Vial 4.0</div>' +
      '<div class="sb-bar"><i></i></div>' +
      '<div class="sb-foot">Grupo Servicon V&amp;D EIRL \\u00b7 Promptive</div>' +
    '</div>';

  // Fuera del <body> que React hidrata: retirarlo nunca rompe la reconciliación.
  document.documentElement.appendChild(el);

  var t0 = Date.now(), done = false;
  function hide(){
    if (done) return; done = true;
    var wait = Math.max(0, 620 - (Date.now() - t0));
    setTimeout(function(){
      el.classList.add('sb-hide');
      setTimeout(function(){ el.parentNode && el.parentNode.removeChild(el) }, 240);
    }, wait);
  }
  window.addEventListener('sigov:ready', hide, { once: true });
  setTimeout(hide, 5000);
})();`

export function BootScreen() {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  )
}
