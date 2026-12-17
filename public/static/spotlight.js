// Home page carousels (the top banner): turns the swipeable row into a carousel with auto-play
// and dots. The top banner crossfades: the slides stack in one place, the next one fades in over
// the current one, a finger swipe moves to the next or previous slide, and only the slide on show
// and the next one load. The first slide shows at once, with no entrance. This file also fades the
// home page sections in as they scroll into view. Without it the row still scrolls and swipes and
// everything is simply shown.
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
  const FADE = 750; // a little longer than the CSS crossfade (700ms)
  const fade = root.classList.contains("cat-hero") && n > 1;
  let index = 0;
  let timer = 0;
  let paused = false;
  let parkTimer = 0;
  // Fetch the pictures of slide i now, so it is ready before its turn.
  const warm = (i) => slides[((i % n) + n) % n]?.querySelectorAll("img[loading=lazy]").forEach((img) => (img.loading = "eager"));
  // Slides that are not on show (or fading out) are taken out of the page: not drawn, not
  // focusable, not read out.
  const park = () => {
    slides.forEach((s, k) => {
      if (k === index) return;
      s.classList.add("is-parked");
      s.classList.remove("is-leaving");
    });
  };

  // CSS animates the slide carrying .is-active; the tab's progress bar runs for DELAY ms.
  root.style.setProperty("--spot-ms", `${DELAY}ms`);
  const activate = (i) => {
    slides.forEach((s, k) => {
      s.classList.toggle("is-active", k === i);
      if (fade) s.inert = k !== i;
    });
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
    if (!fade) {
      track.scrollTo({ left: slides[next].offsetLeft, behavior: calm ? "auto" : "smooth" });
      mark(next);
      return;
    }
    if (next === index) return;
    const from = slides[index];
    const to = slides[next];
    window.clearTimeout(parkTimer);
    to.classList.remove("is-parked", "is-leaving");
    void to.offsetWidth; // its hidden start state is computed, so the fade and the words' entrance play
    from.classList.add("is-leaving");
    mark(next);
    warm(next + 1);
    parkTimer = window.setTimeout(park, calm ? 0 : FADE);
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
  // A finger swipe on the stacked banner moves to the next or previous slide.
  let sx = 0;
  let sy = 0;
  let swiped = false;
  if (fade) {
    track.addEventListener(
      "touchstart",
      (e) => {
        sx = e.touches[0].clientX;
        sy = e.touches[0].clientY;
        swiped = false;
      },
      { passive: true },
    );
    track.addEventListener(
      "touchend",
      (e) => {
        const t = e.changedTouches[0];
        const dx = t.clientX - sx;
        const dy = t.clientY - sy;
        if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
        swiped = true;
        go(index + (dx < 0 ? 1 : -1));
        restart();
      },
      { passive: true },
    );
    // The tap that ended a swipe never opens the slide's link.
    track.addEventListener(
      "click",
      (e) => {
        if (!swiped) return;
        swiped = false;
        e.preventDefault();
      },
      true,
    );
  }
  // Swiping or scrolling the plain row by hand updates the dots.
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
  // The first slide is marked on show in the same frame as the carousel starts, so it is never
  // hidden or delayed: its picture and words are there at once, and only later slides play an entrance.
  // Set in one pass, with nothing that makes the browser lay the page out in between: it is the
  // costliest moment on a slow phone.
  if (fade) root.classList.add("spot-fade");
  slides.forEach((s, k) => {
    s.classList.toggle("is-active", k === 0);
    if (fade && k !== 0) {
      s.inert = true;
      s.classList.add("is-parked");
    }
  });
  if (!calm && n > 1) tabs[0]?.classList.add("is-timing");
  root.classList.add("spot-ready");
  if (fade) warm(1);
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
