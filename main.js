// Contacto: cambia WHATSAPP_NUMBER por el número real de Littium (formato 52XXXXXXXXXX).
// Mientras esté vacío, el botón abre WhatsApp con el mensaje listo para elegir el contacto.
const WHATSAPP_NUMBER = "";
const EMAIL = "Ventas@littium.com";

const LABELS = {
  metal: { yellow: "Oro amarillo", white: "Oro blanco", rose: "Oro rosa", platinum: "Platino" },
  stone: { diamond: "Diamante", sapphire: "Zafiro", emerald: "Esmeralda", ruby: "Rubí" },
  shape: { round: "Redondo", oval: "Oval", princess: "Princesa", pear: "Pera" },
  setting: { solitaire: "Solitario", halo: "Halo", pave: "Banda pavé" },
};

// Precio estimado (orientativo). Base: oro amarillo, diamante redondo 0.5 ct, solitario = $18,500 MXN.
const BASE = 18500;
const PRICE = {
  metal: { yellow: 0, white: 900, rose: 600, platinum: 8900 },
  stoneRate: { diamond: 38000, sapphire: 21000, emerald: 24000, ruby: 27000 },
  shape: { round: 0, oval: 800, princess: 600, pear: 1000 },
  setting: { solitaire: 0, halo: 6900, pave: 4900 },
};

const DEFAULT = { metal: "yellow", stone: "diamond", shape: "round", setting: "solitaire", carat: 1, size: 6 };

const PRESETS = [
  { name: "Clásico eterno", desc: "Diamante redondo en solitario de oro amarillo.", s: { metal: "yellow", stone: "diamond", shape: "round", setting: "solitaire", carat: 1, size: 6 } },
  { name: "Halo luminoso", desc: "Diamante oval rodeado de brillantes, oro blanco.", s: { metal: "white", stone: "diamond", shape: "oval", setting: "halo", carat: 1.5, size: 6 } },
  { name: "Rosa romántico", desc: "Diamante pera sobre banda pavé en oro rosa.", s: { metal: "rose", stone: "diamond", shape: "pear", setting: "pave", carat: 1, size: 6 } },
  { name: "Zafiro real", desc: "Zafiro oval con halo de diamantes en platino.", s: { metal: "platinum", stone: "sapphire", shape: "oval", setting: "halo", carat: 1.8, size: 6 } },
  { name: "Esmeralda moderna", desc: "Esmeralda princesa en solitario de oro amarillo.", s: { metal: "yellow", stone: "emerald", shape: "princess", setting: "solitaire", carat: 1.2, size: 6 } },
  { name: "Rubí pasión", desc: "Rubí redondo sobre banda pavé en oro blanco.", s: { metal: "white", stone: "ruby", shape: "round", setting: "pave", carat: 0.9, size: 6 } },
];

const $ = (s) => document.querySelector(s);
const form = $("#config");
const sizeSel = $("#size");
for (let t = 4; t <= 10; t += 0.5) {
  const o = document.createElement("option");
  o.value = String(t);
  o.textContent = `Talla ${fmtSize(t)} · ${diameter(t)} mm de diámetro interior`;
  sizeSel.appendChild(o);
}

function fmtSize(t) { return Number.isInteger(t) ? String(t) : t.toFixed(1); }
function diameter(t) { return (11.63 + 0.8128 * t).toFixed(1); }
const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });

function price(s) {
  const stone = PRICE.stoneRate[s.stone] * (Math.pow(s.carat, 1.5) - Math.pow(0.5, 1.5));
  const size = s.size > 7 ? (s.size - 7) * 700 : 0;
  const total = BASE + PRICE.metal[s.metal] + stone + PRICE.shape[s.shape] + PRICE.setting[s.setting] + size;
  return Math.max(BASE, Math.round(total / 100) * 100);
}

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const s = { ...DEFAULT };
  for (const k of ["metal", "stone", "shape", "setting"]) if (LABELS[k][p.get(k)]) s[k] = p.get(k);
  const c = parseFloat(p.get("carat"));
  if (c >= 0.5 && c <= 3) s.carat = Math.round(c * 10) / 10;
  const z = parseFloat(p.get("size"));
  if (z >= 4 && z <= 10) s.size = Math.round(z * 2) / 2;
  return s;
}

function readForm() {
  const f = new FormData(form);
  return {
    metal: f.get("metal"), stone: f.get("stone"), shape: f.get("shape"), setting: f.get("setting"),
    carat: Math.round(parseFloat(f.get("carat")) * 10) / 10, size: parseFloat(f.get("size")),
  };
}

function writeForm(s) {
  for (const k of ["metal", "stone", "shape", "setting"]) {
    const el = form.querySelector(`input[name="${k}"][value="${s[k]}"]`);
    if (el) el.checked = true;
  }
  form.carat.value = String(s.carat);
  sizeSel.value = String(s.size);
}

function shareUrl(s) {
  const p = new URLSearchParams({ metal: s.metal, stone: s.stone, shape: s.shape, setting: s.setting, carat: s.carat.toFixed(1), size: String(s.size) });
  return `${location.origin}${location.pathname}#${p}`;
}

function lines(s) {
  return [
    ["Metal", LABELS.metal[s.metal]],
    ["Piedra central", LABELS.stone[s.stone]],
    ["Forma", LABELS.shape[s.shape]],
    ["Montura", LABELS.setting[s.setting]],
    ["Quilates", `${s.carat.toFixed(1)} ct`],
    ["Talla", `${fmtSize(s.size)} (${diameter(s.size)} mm)`],
  ];
}

function message(s) {
  return [
    "Hola Littium, me gustaría cotizar este anillo que diseñé:",
    ...lines(s).map(([k, v]) => `• ${k}: ${v}`),
    `• Precio estimado: ${money.format(price(s))} MXN (estimación)`,
    "",
    `Ver diseño: ${shareUrl(s)}`,
  ].join("\n");
}

let state = readHash();
let api = null;

function refresh() {
  $("#summary").innerHTML = lines(state).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
  $("#price").textContent = `${money.format(price(state))} MXN`;
  $("#caratOut").textContent = `${state.carat.toFixed(1)} ct`;
  for (const k of ["metal", "stone", "shape", "setting"]) $(`[data-val="${k}"]`).textContent = LABELS[k][state[k]];
  $('[data-val="size"]').textContent = `Talla ${fmtSize(state.size)}`;
  const msg = message(state);
  $("#waLink").href = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
  $("#mailLink").href = `mailto:${EMAIL}?subject=${encodeURIComponent("Cotización de anillo diseñado en línea")}&body=${encodeURIComponent(msg)}`;
  history.replaceState(null, "", "#" + shareUrl(state).split("#")[1]);
  if (api) api.update(state);
}

function apply(s) {
  state = { ...s };
  writeForm(state);
  refresh();
}

form.addEventListener("input", () => { state = readForm(); refresh(); });
form.addEventListener("change", () => { state = readForm(); refresh(); });

// Cotizar popover
const quoteBtn = $("#quoteBtn"), quoteMenu = $("#quoteMenu");
quoteBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  const open = quoteMenu.hidden;
  quoteMenu.hidden = !open;
  quoteBtn.setAttribute("aria-expanded", String(open));
});
document.addEventListener("click", (e) => {
  if (!quoteMenu.hidden && !quoteMenu.contains(e.target)) {
    quoteMenu.hidden = true;
    quoteBtn.setAttribute("aria-expanded", "false");
  }
});

// Imagen PNG del lienzo con una franja de marca.
function composeImage() {
  const src = $("#ring-canvas");
  if (api) api.render();
  const w = src.width, h = src.height, band = Math.round(Math.max(90, h * 0.14));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h + band;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(w / 2, h * 0.42, 10, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(1, "#f1ece4");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h + band);
  ctx.drawImage(src, 0, 0);
  ctx.fillStyle = "#b8955a";
  ctx.fillRect(w * 0.1, h, w * 0.8, Math.max(1, band * 0.012));
  ctx.textAlign = "center";
  ctx.fillStyle = "#1e1e1e";
  ctx.font = `500 ${Math.round(band * 0.3)}px "Playfair Display", Georgia, serif`;
  ctx.fillText("LITTIUM", w / 2, h + band * 0.45);
  ctx.font = `500 ${Math.round(band * 0.15)}px Montserrat, sans-serif`;
  ctx.fillStyle = "rgba(30,30,30,.7)";
  const s = state;
  ctx.fillText(`${LABELS.metal[s.metal]} · ${LABELS.stone[s.stone]} ${LABELS.shape[s.shape].toLowerCase()} ${s.carat.toFixed(1)} ct · ${LABELS.setting[s.setting]}`, w / 2, h + band * 0.75);
  return c;
}
window.__composeImage = () => composeImage().toDataURL("image/png");

function saveImage() {
  composeImage().toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "littium-mi-anillo.png";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }, "image/png");
}
$("#saveBtn").addEventListener("click", saveImage);
$("#saveBtn2").addEventListener("click", saveImage);

// Presets
const grid = $("#presetGrid");
PRESETS.forEach((p, i) => {
  const card = document.createElement("button");
  card.type = "button";
  card.className = "preset";
  card.innerHTML = `<span class="thumb"><img alt="" data-i="${i}" hidden></span>
    <span class="p-name">${p.name}</span><span class="p-desc">${p.desc}</span>
    <span class="p-price">Estimado ${money.format(price(p.s))} MXN</span><span class="p-cta">Probar este diseño</span>`;
  card.addEventListener("click", () => {
    apply(p.s);
    document.getElementById("disenador").scrollIntoView({ behavior: "smooth" });
  });
  grid.appendChild(card);
});

// Controles de la vista
const rotateBtn = $("#rotateBtn");
const setRotateUi = (on) => rotateBtn.setAttribute("aria-pressed", String(on));
rotateBtn.addEventListener("click", () => {
  if (!api) return;
  const on = !api.isAutoRotate();
  api.setAutoRotate(on);
  setRotateUi(on);
});
$("#resetBtn").addEventListener("click", () => api && api.resetView());

writeForm(state);
refresh();

function fallback() {
  $("#ring-canvas").style.display = "none";
  $(".webgl-fallback").hidden = false;
  document.querySelectorAll(".tool").forEach((b) => (b.disabled = true));
  $("#saveBtn2").disabled = true;
  window.__ringThumbsDone = true;
}

function webglOk() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch (e) {
    return false;
  }
}

if (!webglOk()) {
  fallback();
} else {
  import("./scene.js")
    .then(async (m) => {
      api = await m.initScene($("#ring-canvas"), state, { onAutoRotate: setRotateUi });
      window.__ring = api;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        api.setAutoRotate(false);
        setRotateUi(false);
      }
      await api.hdrReady;
      document.querySelectorAll("#presetGrid img").forEach((img) => {
        img.src = api.thumbnail(PRESETS[+img.dataset.i].s);
        img.hidden = false;
      });
      window.__ringThumbsDone = true;
    })
    .catch(() => fallback());
}
