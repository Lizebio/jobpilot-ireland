// Formas "líquidas" que se mexem devagar: a borda ondulada do painel do app e a bolha da página inicial.
// Mesma linguagem da tela de entrar (auth.js). Param sozinhas quando o elemento sai da página.
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function closedPath(pts) {
  const n = pts.length;
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d + "Z";
}
function openPath(pts) {
  let d = "";
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

function animate(el, frame) {
  let t = Math.random() * 100, last = performance.now();
  const tick = (now) => {
    if (!el.isConnected) return;
    t += Math.min(64, now - last) / 1000; last = now;
    frame(t);
    if (!still()) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// Borda ondulada à esquerda do painel de papel (o "líquido" entre o menu e o conteúdo).
export function liquidEdge(svg, { width = 30, amp = 20, step = 70 } = {}) {
  const path = svg.querySelector("path");
  let H = 0, lastT = 0;
  const ro = new ResizeObserver(() => { H = svg.clientHeight; svg.setAttribute("viewBox", `0 0 ${width} ${H}`); draw(lastT); });
  ro.observe(svg);
  animate(svg, (t) => { if (!svg.isConnected) return ro.disconnect(); draw(t); });
  function draw(t) {
    lastT = t;
    if (!H) return;
    const n = Math.max(4, Math.ceil(H / step));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const y = (i / n) * H;
      const taper = Math.min(1, y / 90, (H - y) / 90);
      const w = 0.55 + 0.3 * Math.sin(t * 0.9 + y * 0.011) + 0.15 * Math.sin(t * 1.7 - y * 0.023);
      pts.push([width - amp * Math.max(0, w) * taper, y]);
    }
    path.setAttribute("d", `M${width},0L${pts[0][0].toFixed(1)},0${openPath(pts)}L${width},${H}Z`);
  }
}

// Bolha que respira (recorta o elemento com clip-path).
export function liquidBlob(el, { points = 9, wobble = 0.07 } = {}) {
  const seeds = Array.from({ length: points }, () => [Math.random() * 6, 0.6 + Math.random() * 0.7]);
  animate(el, (t) => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w) return;
    const cx = w / 2, cy = h / 2, rx = w / 2 * 0.94, ry = h / 2 * 0.94;
    const pts = seeds.map(([ph, sp], i) => {
      const a = (i / points) * Math.PI * 2;
      const k = 1 - wobble + wobble * Math.sin(t * sp + ph) + wobble * 0.5 * Math.sin(t * sp * 1.7 + ph * 2);
      return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k];
    });
    el.style.clipPath = el.style.webkitClipPath = `path("${closedPath(pts)}")`;
  });
}
