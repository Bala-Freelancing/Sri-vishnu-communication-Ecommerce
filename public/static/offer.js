// Today's offer pop-up: opens the closed <dialog> the page carries, once per visit (browser
// session) for each set of offer versions. Closing it, or following a button, counts as seen.
// With two or three offers the card is a row of slides: it moves on by itself every few seconds,
// goes round once and rests on the first; touching it, a dot or a key stops it for good, and a
// mouse over it pauses it.
(() => {
  "use strict";
  const dialog = document.getElementById("daily-offer");
  if (!dialog || typeof dialog.showModal !== "function") return;
  const KEY = "sv-offer-seen";
  const version = dialog.dataset.offer || "";
  let seen = null;
  try {
    seen = sessionStorage.getItem(KEY);
  } catch {
    // Storage blocked (private mode): show it, but only on this page.
  }
  if (seen === version) return;

  const remember = () => {
    try {
      sessionStorage.setItem(KEY, version);
    } catch {
      // Nothing to do: it simply shows again on the next page.
    }
  };
  dialog.addEventListener("close", remember);
  dialog.querySelectorAll("a").forEach((a) => a.addEventListener("click", remember));
  // A tap on the dimmed page around the card closes it.
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });

  const startSlides = slides(dialog);
  // A moment after the page appears, so it doesn't fight the first look at the page.
  setTimeout(() => {
    if (dialog.open || document.visibilityState === "hidden") return;
    // Every slide's picture is needed now, not when it scrolls into the card.
    dialog.querySelectorAll("img[loading=lazy]").forEach((img) => (img.loading = "eager"));
    dialog.showModal();
    startSlides();
  }, 1200);

  function slides(root) {
    const track = root.querySelector("[data-offer-track]");
    const items = track ? Array.from(track.querySelectorAll("[data-offer-slide]")) : [];
    const dots = Array.from(root.querySelectorAll("[data-offer-dot]"));
    const n = items.length;
    if (n < 2) return () => {};
    const DELAY = 7000;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let index = 0;
    let shown = 1; // slides shown so far on the automatic round
    let timer = 0;
    let stopped = calm;
    let paused = false;
    root.style.setProperty("--offer-ms", `${DELAY}ms`);

    const mark = (i) => {
      index = i;
      dots.forEach((d, k) => {
        if (k === i) d.setAttribute("aria-current", "true");
        else d.removeAttribute("aria-current");
        d.classList.remove("is-timing");
      });
      if (!stopped && dots[i]) {
        void dots[i].offsetWidth; // restart the fill
        dots[i].classList.add("is-timing");
      }
    };
    const go = (i) => {
      track.scrollTo({ left: items[i].offsetLeft - track.offsetLeft, behavior: calm ? "auto" : "smooth" });
      mark(i);
    };
    const tick = () => {
      window.clearTimeout(timer);
      if (stopped) return;
      timer = window.setTimeout(() => {
        if (paused || document.hidden || !root.open) return tick();
        if (shown >= n) {
          // Once round: back to the first offer, and rest there.
          stopped = true;
          go(0);
          return;
        }
        shown += 1;
        go((index + 1) % n);
        tick();
      }, DELAY);
    };
    const stop = () => {
      if (stopped) return;
      stopped = true;
      window.clearTimeout(timer);
      dots.forEach((d) => d.classList.remove("is-timing"));
    };

    dots.forEach((d, i) =>
      d.addEventListener("click", () => {
        stop();
        go(i);
      }),
    );
    // A finger, a wheel or a key on the card is the visitor taking over.
    ["pointerdown", "wheel", "keydown"].forEach((type) => root.addEventListener(type, stop, { passive: true }));
    // The card, not the dialog: the dimmed page around it counts as the dialog too.
    const card = root.querySelector(".offer-card") || root;
    card.addEventListener("mouseenter", () => {
      paused = true;
      root.classList.add("is-paused");
    });
    card.addEventListener("mouseleave", () => {
      paused = false;
      root.classList.remove("is-paused");
      if (!stopped) mark(index); // a fresh full wait, matching the restarted fill
      tick();
    });
    // Swiping by hand moves the dots with it.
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
    root.addEventListener("close", () => {
      stopped = true;
      window.clearTimeout(timer);
    });
    return () => {
      mark(0);
      tick();
    };
  }
})();
