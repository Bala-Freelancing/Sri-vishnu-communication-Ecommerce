// Home page carousels (the category banners and the product spotlight): turns each swipeable
// row into a carousel with auto-play, arrows, tabs and a counter, plays each slide's entrance as
// it arrives, and fades the home page sections in as they scroll into view. Without this file
// the rows still scroll and swipe and everything is simply shown.
document.querySelectorAll("[data-spotlight]").forEach((root) => {
  "use strict";
  const track = root.querySelector("[data-spot-track]");
  if (!track) return;
  const slides = Array.from(track.children);
  const n = slides.length;
  const tabs = Array.from(root.querySelectorAll("[data-spot-tab]"));
  const count = root.querySelector("[data-spot-count]");
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DELAY = 6000;
  let index = 0;
  let timer = 0;
  let paused = false;

  // CSS animates the slide carrying .is-active; the tab's progress bar runs for DELAY ms.
  root.style.setProperty("--spot-ms", `${DELAY}ms`);
  const activate = (i) => {
    slides.forEach((s, k) => s.classList.toggle("is-active", k === i));
    tabs.forEach((t) => t.classList.remove("is-timing"));
    if (!calm && n > 1 && tabs[i]) {
      void tabs[i].offsetWidth; // restart the progress animation
      tabs[i].classList.add("is-timing");
    }
  };
  const mark = (i) => {
    index = i;
    activate(i);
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
    }, DELAY);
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
  // The visitor's own pause button wins over hover and focus.
  let held = false;
  const hold = root.querySelector("[data-spot-hold]");
  if (hold && (calm || n < 2)) hold.remove();
  hold?.addEventListener("click", () => {
    held = !held;
    hold.setAttribute("aria-pressed", String(held));
    hold.setAttribute("aria-label", held ? "Play the banner" : "Pause the banner");
    pause(held);
  });
  // Stop moving while the visitor is reading or using it.
  const pause = (on) => {
    on = on || held;
    paused = on;
    root.classList.toggle("is-paused", on);
    if (!on) restart(); // a fresh full interval, matching the restarted progress bar
    if (!on) activate(index);
  };
  root.addEventListener("mouseenter", () => pause(true));
  root.addEventListener("mouseleave", () => pause(false));
  root.addEventListener("focusin", () => pause(true));
  root.addEventListener("focusout", () => pause(false));
  root.addEventListener("touchstart", () => pause(true), { passive: true });
  root.classList.add("spot-ready");
  // Two frames later, so the first slide's hidden start state is painted and its entrance plays.
  requestAnimationFrame(() => requestAnimationFrame(() => activate(index)));
  restart();
});

// Sections below the banner rise into place as they scroll into view.
(() => {
  "use strict";
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
  const items = document.querySelectorAll("main > section:not(.spotlight):not(.cat-hero), main > .section");
  const show = (el) => {
    el.classList.add("is-in");
    seen.unobserve(el);
  };
  const seen = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        // In view, or already scrolled past (a jump with End, an anchor or find-in-page): show it.
        if (e.isIntersecting || e.boundingClientRect.top < 0) show(e.target);
      }
    },
    { rootMargin: "0px 0px -8% 0px" },
  );
  items.forEach((el) => {
    el.classList.add("reveal");
    seen.observe(el);
  });
  // A jump far down the page skips sections without crossing them: never leave one hidden above.
  let pending = false;
  window.addEventListener(
    "scroll",
    () => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        for (const el of items) if (!el.classList.contains("is-in") && el.getBoundingClientRect().top < window.innerHeight) show(el);
      });
    },
    { passive: true },
  );
  // Printing shows everything.
  window.addEventListener("beforeprint", () => items.forEach(show));
})();
