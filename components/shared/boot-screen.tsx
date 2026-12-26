/**
 * Preloader de arranque.
 *
 * IMPORTANTE: el overlay se construye desde un script inline y se cuelga de
 * <html>, FUERA del árbol que React hidrata. Si viviera dentro de <body> como
 * markup de React, retirarlo con JS rompería la reconciliación
 * ("Failed to execute 'insertBefore' on 'Node'") y tumbaría la app.
 *
 * Este componente solo emite <style> y <script>, que nunca se eliminan.
 *
 * Una sola pantalla de carga (26/12, 3.ª ronda: «al recargar hay como dos»).
 * Antes, al recargar dentro del sistema se veía este arranque y, apenas se
 * retiraba, la pantalla de carga de la ruta (`PantallaDeCarga`), con otro
 * dibujo. Ahora:
 *  · las dos usan el mismo marcado y esta misma hoja (clases `.sgc-*`, que
 *    quedan en el <head> para toda la sesión), así que son idénticas;
 *  · mientras el arranque está en pantalla, la de la ruta no se pinta
 *    (`html:has(> #sigov-boot)`), y el arranque no se retira hasta que la app
 *    avisó `sigov:ready` Y no queda ninguna pantalla de carga de ruta montada.
 *    El ojo ve una sola espera, continua, de principio a fin.
 *
 * En la app Android (agente «SIGOV-App») este arranque no se pinta: la app
 * muestra la misma pantalla, nativa, hasta que `window.__sigovListo` es true y
 * no queda pantalla de carga de ruta (pantalla-portal de la app).
 *
 * Detalles: las piezas del isotipo Servicon llegan y encajan, la placa gira
 * por tercios dentro de un aro con los colores de la marca, tres puntos de
 * esos colores orbitan por detrás, suben partículas de luz, la regla de
 * progresivas con su cometa y el mensaje cambia según la etapa.
 */

/** Las etapas que se leen bajo la regla, en orden */
export const ETAPAS_DE_CARGA = ['Verificando tu sesión', 'Cargando tu contrato', 'Preparando tu panel']

// Partículas: posición horizontal, retraso y duración (fijas: mismo dibujo en servidor y cliente)
export const PARTICULAS = [
  [8, 0, 9], [17, 3.5, 11], [26, 1.2, 8], [38, 5, 12], [47, 2.2, 10],
  [58, 6.4, 9], [66, 0.8, 13], [77, 4.1, 10], [86, 2.8, 11], [94, 5.6, 9],
] as const

const CSS = `
@property --sgc-giro{syntax:'<angle>';inherits:false;initial-value:0deg}
.sgc{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;overflow:hidden;color:#fff;
  background:radial-gradient(70% 55% at 88% -8%,rgba(47,128,208,.5),transparent 62%),radial-gradient(60% 50% at -8% 108%,rgba(107,180,59,.2),transparent 60%),linear-gradient(160deg,#013D7C 0%,#013266 46%,#011D3D 100%);
  font-family:Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif}
#sigov-boot.sgc{z-index:2147483000;opacity:1;transition:opacity .5s ease-out,visibility .5s ease-out}
#sigov-boot.sb-hide{opacity:0;visibility:hidden;pointer-events:none}
.sgc-luz{position:absolute;inset:-20%;background:radial-gradient(35% 30% at 30% 35%,rgba(91,155,224,.22),transparent 70%);animation:sgc-deriva 14s ease-in-out infinite alternate;pointer-events:none}
.sgc-part{position:absolute;inset:0;pointer-events:none}
.sgc-part i{position:absolute;bottom:-12px;width:4px;height:4px;border-radius:9999px;background:rgba(255,255,255,.55);box-shadow:0 0 8px rgba(143,210,110,.8);opacity:0;animation:sgc-sube-luz linear infinite}
.sgc-part i:nth-child(3n){background:rgba(107,180,59,.8);width:3px;height:3px}
.sgc-part i:nth-child(4n){background:rgba(240,138,75,.7);width:3px;height:3px}
.sgc-in{position:relative;display:flex;flex-direction:column;align-items:center;text-align:center}
.sgc-logo{position:relative;display:grid;place-items:center;width:88px;height:88px;border-radius:21px}
.sgc-orbita{position:absolute;inset:-38px;transform:rotate(-18deg) scaleY(.42);pointer-events:none;z-index:0}
.sgc-orbita>span{position:absolute;inset:0;border-radius:9999px;border:1px solid rgba(255,255,255,.10);animation:sgc-orbita 7s linear infinite}
.sgc-orbita i{position:absolute;inset:0;border-radius:9999px}
.sgc-orbita i:before{content:'';position:absolute;left:50%;top:-5px;width:10px;height:10px;margin-left:-5px;border-radius:9999px;transform:scaleY(2.38)}
.sgc-orbita i:nth-child(1):before{background:#2F80D0;box-shadow:0 0 12px #2F80D0}
.sgc-orbita i:nth-child(2){transform:rotate(120deg)}.sgc-orbita i:nth-child(2):before{background:#6BB43B;box-shadow:0 0 12px #6BB43B}
.sgc-orbita i:nth-child(3){transform:rotate(240deg)}.sgc-orbita i:nth-child(3):before{background:#F08A4B;box-shadow:0 0 12px #F08A4B}
.sgc-placa{position:absolute;inset:0;z-index:1;border-radius:21px;background:#fff;box-shadow:0 18px 40px -12px rgba(0,0,0,.6);animation:sgc-placa .6s cubic-bezier(.3,1.3,.5,1) backwards}
.sgc-aro,.sgc-halo{position:absolute;pointer-events:none;z-index:1;
  background:conic-gradient(from var(--sgc-giro),#2F80D0,#0B8637,#6BB43B,#F08A4B,transparent 78%,#2F80D0);
  animation:sgc-giro 3.6s linear infinite,sgc-ap .7s ease-out .4s backwards}
.sgc-aro{inset:-5px;border-radius:26px;padding:2.5px;
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;
  mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)}
.sgc-halo{inset:-12px;border-radius:32px;filter:blur(18px);opacity:.55}
.sgc-giro{position:relative;z-index:2;width:66px;height:59px;animation:sgc-ciclo 5.4s 1.6s infinite}
.sgc-giro img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;transform-origin:50% 50%;
  animation:sgc-entra 1.4s cubic-bezier(.22,.9,.3,1) backwards,sgc-aire 5.4s cubic-bezier(.45,0,.55,1) 1.6s infinite}
.sgc-az{--dx:-46%;--dy:6%}
.sgc-ve{--dx:30%;--dy:-44%;animation-delay:.18s,1.6s!important}
.sgc-na{--dx:30%;--dy:44%;animation-delay:.36s,1.6s!important}
.sgc-word{margin-top:30px;font-weight:700;font-size:32px;line-height:34px;letter-spacing:.05em;animation:sgc-sube .7s cubic-bezier(.2,.7,.2,1) .9s backwards}
.sgc-word b{color:#6BB43B;font-weight:700}
.sgc-tag{margin-top:6px;color:rgba(255,255,255,.75);font-size:13px;line-height:16px;font-weight:500;animation:sgc-sube .7s cubic-bezier(.2,.7,.2,1) 1s backwards}
.sgc-ruta{position:relative;margin-top:32px;width:240px;height:28px;animation:sgc-sube .7s cubic-bezier(.2,.7,.2,1) 1.15s backwards}
.sgc-regla{position:absolute;left:0;right:0;top:50%;height:6px;transform:translateY(-50%);
  background:repeating-linear-gradient(90deg,rgba(255,255,255,.28) 0 1px,transparent 1px 48px),repeating-linear-gradient(90deg,rgba(255,255,255,.14) 0 1px,transparent 1px 12px);
  background-size:100% 100%,100% 50%;background-position:0 0,0 50%;background-repeat:no-repeat;
  -webkit-mask:linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent);mask:linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent)}
.sgc-linea{position:absolute;left:0;right:0;top:50%;height:2px;transform:translateY(-50%);border-radius:2px;background:rgba(255,255,255,.15)}
.sgc-viaje{position:absolute;inset:0;overflow:hidden;border-radius:9999px}
.sgc-estela{position:absolute;top:50%;height:3px;width:38%;left:-38%;transform:translateY(-50%);border-radius:3px;
  background:linear-gradient(90deg,transparent,#2F80D0 35%,#6BB43B 80%,#fff);box-shadow:0 0 14px rgba(107,180,59,.6);
  animation:sgc-estela 2.4s cubic-bezier(.65,0,.35,1) infinite}
.sgc-estela:after{content:'';position:absolute;right:-4px;top:50%;width:9px;height:9px;border-radius:9999px;transform:translateY(-50%);
  background:#fff;box-shadow:0 0 12px 3px rgba(107,180,59,.8)}
.sgc-msg{position:relative;margin-top:14px;height:16px;min-width:240px;color:rgba(255,255,255,.8);font-size:12px;line-height:16px;animation:sgc-sube .7s cubic-bezier(.2,.7,.2,1) 1.25s backwards}
.sgc-msg span{display:inline-block;animation:sgc-msg .45s cubic-bezier(.2,.7,.2,1) backwards}
.sgc-msg span:after{content:'';display:inline-block;width:1.2em;text-align:left;animation:sgc-puntos 1.2s steps(4,end) infinite}
.sgc-pie{position:absolute;left:0;right:0;bottom:24px;display:flex;flex-direction:column;align-items:center;gap:6px;color:rgba(255,255,255,.6);font-size:12px;line-height:16px;text-align:center}
.sgc-pie b{font-weight:500;color:rgba(255,255,255,.45)}
@keyframes sgc-giro{to{--sgc-giro:360deg}}
@keyframes sgc-ap{from{opacity:0}to{opacity:1}}
@keyframes sgc-placa{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:none}}
@keyframes sgc-entra{0%{opacity:0;transform:translate(var(--dx),var(--dy)) rotate(-140deg) scale(.4)}55%{opacity:1}
  80%{transform:translate(calc(var(--dx)*-.06),calc(var(--dy)*-.06)) rotate(6deg) scale(1.04)}100%{opacity:1;transform:none}}
@keyframes sgc-ciclo{0%,12%{transform:rotate(0);animation-timing-function:cubic-bezier(.65,0,.25,1)}
  30%,45%{transform:rotate(120deg);animation-timing-function:cubic-bezier(.65,0,.25,1)}
  63%,78%{transform:rotate(240deg);animation-timing-function:cubic-bezier(.65,0,.25,1)}96%,100%{transform:rotate(360deg)}}
@keyframes sgc-aire{0%,12%,30%,45%,63%,78%,96%,100%{translate:0 0}21%,54%,87%{translate:calc(var(--dx)*.16) calc(var(--dy)*.16)}}
@keyframes sgc-orbita{to{transform:rotate(360deg)}}
@keyframes sgc-estela{from{left:-38%}to{left:100%}}
@keyframes sgc-sube{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes sgc-msg{from{opacity:0;transform:translateY(6px);filter:blur(3px)}to{opacity:1;transform:none;filter:none}}
@keyframes sgc-puntos{0%{content:''}25%{content:'.'}50%{content:'..'}75%{content:'...'}}
@keyframes sgc-deriva{from{transform:translate3d(-4%,-3%,0) scale(1)}to{transform:translate3d(8%,6%,0) scale(1.12)}}
@keyframes sgc-sube-luz{0%{transform:translateY(0);opacity:0}12%{opacity:.9}85%{opacity:.5}100%{transform:translateY(-105vh);opacity:0}}
html:has(> #sigov-boot) .sigov-pantalla-carga{opacity:0!important}
@media (prefers-reduced-motion:reduce){.sgc *,.sgc *:before,.sgc *:after{animation:none!important}.sgc-viaje,.sgc-part{display:none}}
`

const SCRIPT = `(function(){
  // La app Android pregunta por esto para retirar su pantalla de carga nativa
  // (idéntica a esta) recién cuando el sistema terminó de abrir.
  window.__sigovListo = false;
  window.addEventListener('sigov:ready', function(){ window.__sigovListo = true }, { once: true });
  // Dentro de la app la espera la muestra la app (la misma, nativa): aquí no se
  // pinta otra encima, que es lo que hacía ver dos pantallas de carga.
  if (/SIGOV-App/.test(navigator.userAgent)) return;
  if (document.getElementById('sigov-boot')) return;
  var etapas = ${JSON.stringify(['Abriendo SIGOV', ...ETAPAS_DE_CARGA])};
  var part = ${JSON.stringify(PARTICULAS)}.map(function(p){
    return '<i style="left:' + p[0] + '%;animation-duration:' + p[2] + 's;animation-delay:' + p[1] + 's"></i>';
  }).join('');
  var el = document.createElement('div');
  el.id = 'sigov-boot';
  el.className = 'sgc';
  el.setAttribute('aria-hidden','true');
  el.innerHTML =
    '<span class="sgc-luz"></span><span class="sgc-part">' + part + '</span>' +
    '<div class="sgc-in">' +
      '<div class="sgc-logo">' +
        '<span class="sgc-orbita"><span><i></i><i></i><i></i></span></span>' +
        '<span class="sgc-halo"></span><span class="sgc-aro"></span><span class="sgc-placa"></span>' +
        '<span class="sgc-giro">' +
          '<img class="sgc-az" src="/marca/piezas/azul.png" alt=""/>' +
          '<img class="sgc-ve" src="/marca/piezas/verde.png" alt=""/>' +
          '<img class="sgc-na" src="/marca/piezas/naranja.png" alt=""/>' +
        '</span>' +
      '</div>' +
      '<div class="sgc-word">SIGO<b>V</b></div>' +
      '<div class="sgc-tag">Gesti\\u00f3n Operativa Vial 4.0</div>' +
      '<div class="sgc-ruta"><span class="sgc-regla"></span><span class="sgc-linea"></span><span class="sgc-viaje"><span class="sgc-estela"></span></span></div>' +
      '<div class="sgc-msg"><span>' + etapas[0] + '</span></div>' +
    '</div>' +
    '<div class="sgc-pie">Grupo Servicon V&amp;D EIRL \\u00b7 Promptive</div>';

  // Fuera del <body> que React hidrata: retirarlo nunca rompe la reconciliación.
  document.documentElement.appendChild(el);

  // El mensaje avanza por las etapas (la última se queda)
  var i = 0, msg = el.querySelector('.sgc-msg');
  var rotar = setInterval(function(){
    if (i >= etapas.length - 1) return clearInterval(rotar);
    i++; msg.innerHTML = '<span>' + etapas[i] + '</span>';
  }, 1700);

  // Se retira cuando la app está lista Y no queda una pantalla de carga de
  // ruta montada: una sola espera continua. Mínimo de 1,3 s para ver la marca armada.
  var t0 = Date.now(), listo = false, done = false;
  function quitar(){
    if (done) return; done = true; clearInterval(vigia); clearInterval(rotar);
    el.classList.add('sb-hide');
    setTimeout(function(){ el.parentNode && el.parentNode.removeChild(el) }, 520);
  }
  var vigia = setInterval(function(){
    if (!listo || Date.now() - t0 < 1300) return;
    if (!document.querySelector('.sigov-pantalla-carga')) quitar();
  }, 150);
  window.addEventListener('sigov:ready', function(){ listo = true }, { once: true });
  setTimeout(quitar, 12000);
})();`

export function BootScreen() {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  )
}
