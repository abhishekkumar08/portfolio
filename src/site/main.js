const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp01 = (x) => Math.min(1, Math.max(0, x));

const yr = document.getElementById("yr");
if (yr) yr.textContent = new Date().getFullYear();

// Reveal on scroll
const revealEls = document.querySelectorAll(".reveal");
const reveal = (el) => {
  el.classList.add("in");
  el.querySelectorAll("[data-count]").forEach(countUp);
};

function countUp(el) {
  const to = Number(el.dataset.count);
  if (reduceMotion || !Number.isFinite(to)) return;
  const start = performance.now();
  const dur = 1100;
  const tick = (now) => {
    const t = clamp01((now - start) / dur);
    el.textContent = String(Math.round(to * (1 - Math.pow(1 - t, 3))));
    if (t < 1) requestAnimationFrame(tick);
  };
  el.textContent = "0";
  requestAnimationFrame(tick);
}

if ("IntersectionObserver" in window && !reduceMotion) {
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          reveal(e.target);
          io.unobserve(e.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
  );
  revealEls.forEach((el) => io.observe(el));
} else {
  revealEls.forEach((el) => el.classList.add("in"));
}

// Timeline line draws as you scroll through the experience section
const timeline = document.querySelector(".timeline");
let ticking = false;
function updateTimeline() {
  ticking = false;
  if (!timeline) return;
  const r = timeline.getBoundingClientRect();
  const p = clamp01((window.innerHeight * 0.65 - r.top) / r.height);
  timeline.style.setProperty("--p", reduceMotion ? "1" : p.toFixed(3));
}
window.addEventListener(
  "scroll",
  () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(updateTimeline);
    }
  },
  { passive: true },
);
window.addEventListener("resize", updateTimeline);
updateTimeline();

// Section index overlay (main page only)
const indexBtn = document.getElementById("index-btn");
const indexEl = document.getElementById("index");
if (indexBtn && indexEl) {
  const closeBtn = indexEl.querySelector(".index-close");
  const setIndex = (open) => {
    indexEl.hidden = !open;
    indexBtn.setAttribute("aria-expanded", String(open));
    document.body.style.overflow = open ? "hidden" : "";
    if (open) indexEl.querySelector("a").focus();
    else indexBtn.focus();
  };
  indexBtn.addEventListener("click", () => setIndex(indexEl.hidden));
  closeBtn.addEventListener("click", () => setIndex(false));
  indexEl.addEventListener("click", (e) => {
    if (e.target.closest("a")) setIndex(false);
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !indexEl.hidden) setIndex(false);
  });
}

// Hero galaxy: loaded after first paint; the page is complete without it
const canvas = document.getElementById("hero-canvas");
function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch (e) {
    return false;
  }
}
if (canvas && hasWebGL()) {
  const start = () =>
    import("./galaxy.js")
      .then((m) => m.startGalaxy(canvas, { still: reduceMotion }))
      .catch(() => {});
  if ("requestIdleCallback" in window) requestIdleCallback(start, { timeout: 1500 });
  else setTimeout(start, 400);
}

// WebMCP: tools for in-browser AI agents, only where the browser supports it
if ("modelContext" in document || "modelContext" in navigator) import("./webmcp.js").catch(() => {});
