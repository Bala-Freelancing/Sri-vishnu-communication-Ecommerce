// Home page spotlight: turns the swipeable row of products into a carousel with auto-play,
// arrows, tabs and a counter. Without this file the row still scrolls and swipes.
(() => {
  "use strict";
  const root = document.querySelector("[data-spotlight]");
  const track = root?.querySelector("[data-spot-track]");
  if (!root || !track) return;
  const slides = Array.from(track.children);
  const n = slides.length;
  const tabs = Array.from(root.querySelectorAll("[data-spot-tab]"));
  const count = root.querySelector("[data-spot-count]");
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let index = 0;
  let timer = 0;
  let paused = false;

  const mark = (i) => {
    index = i;
    tabs.forEach((t, k) => (k === i ? t.setAttribute("aria-current", "true") : t.removeAttribute("aria-current")));
    if (count) count.textContent = `${i + 1} / ${n}`;
    // Keep the active tab visible in its own scrolling row, without moving the page.
    const tab = tabs[i];
    const row = tab?.parentElement;
    if (tab && row) row.scrollTo({ left: tab.offsetLeft - row.offsetLeft - 16, behavior: calm ? "auto" : "smooth" });
  };
  const go = (i) => {
    const next = ((i % n) + n) % n;
    track.scrollTo({ left: slides[next].offsetLeft, behavior: calm ? "auto" : "smooth" });
    mark(next);
  };
  const restart = () => {
    window.clearInterval(timer);
    if (calm || n < 2) return;
    timer = window.setInterval(() => {
      if (!paused && !document.hidden) go(index + 1);
    }, 6000);
  };

  root.querySelectorAll(".js-only").forEach((el) => (el.hidden = false));
  root.querySelector("[data-spot-prev]")?.addEventListener("click", () => (go(index - 1), restart()));
  root.querySelector("[data-spot-next]")?.addEventListener("click", () => (go(index + 1), restart()));
  tabs.forEach((t, i) =>
    t.addEventListener("click", (e) => {
      e.preventDefault();
      go(i);
      restart();
    }),
  );
  // Swiping or scrolling by hand updates the tabs and counter.
  let settle = 0;
  track.addEventListener(
    "scroll",
    () => {
      window.clearTimeout(settle);
      settle = window.setTimeout(() => {
        const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
        if (i !== index && i >= 0 && i < n) mark(i);
      }, 80);
    },
    { passive: true },
  );
  track.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    go(index + step);
    restart();
  });
  // Stop moving while the visitor is reading or using it.
  root.addEventListener("mouseenter", () => (paused = true));
  root.addEventListener("mouseleave", () => (paused = false));
  root.addEventListener("focusin", () => (paused = true));
  root.addEventListener("focusout", () => (paused = false));
  root.addEventListener("touchstart", () => (paused = true), { passive: true });
  restart();
})();
