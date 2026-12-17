// The store's cart. It lives in this browser only (localStorage "cart:v1"), as a list of
// { v: variant id, c: colour id or null, q: quantity }. Prices are never stored here: the cart
// page asks /cart/data, and the server prices the order again when it is saved.
// Everything is built with textContent (no innerHTML), as the store's CSP and safety rules require.
// Without this file the site still works: "Request order" requests a single product.
(() => {
  "use strict";
  const KEY = "cart:v1";
  const MAX_LINES = 20;
  const MAX_QTY = 10;

  document.documentElement.classList.add("js");

  const read = () => {
    try {
      const data = JSON.parse(localStorage.getItem(KEY) || "[]");
      if (!Array.isArray(data)) return [];
      return data
        .filter((l) => l && Number.isInteger(l.v) && l.v > 0 && Number.isInteger(l.q) && l.q > 0 && (l.c === null || (Number.isInteger(l.c) && l.c > 0)))
        .slice(0, MAX_LINES)
        .map((l) => ({ v: l.v, c: l.c, q: Math.min(l.q, MAX_QTY) }));
    } catch {
      return [];
    }
  };
  // True once the cart is really saved in this browser.
  const write = (lines) => {
    let saved = true;
    try {
      if (lines.length) localStorage.setItem(KEY, JSON.stringify(lines));
      else localStorage.removeItem(KEY);
    } catch {
      /* Private mode or storage full: the cart just won't persist. */
      saved = false;
    }
    showCount(saved ? lines : read());
    return saved;
  };

  let shownCount = -1;
  const showCount = (lines) => {
    const n = lines.reduce((sum, l) => sum + l.q, 0);
    const grew = shownCount >= 0 && n > shownCount;
    shownCount = n;
    document.querySelectorAll("[data-cart-count]").forEach((el) => {
      el.textContent = n ? String(n) : "";
      el.hidden = n === 0;
      el.setAttribute("aria-label", `${n} ${n === 1 ? "item" : "items"} in cart`);
      // One small pulse when something was added (CSS, and only with motion allowed).
      if (grew) {
        el.classList.remove("is-bumped");
        void el.offsetWidth;
        el.classList.add("is-bumped");
      }
    });
  };

  // ---- Product page: photo thumbnails swap the big picture ----
  const main = document.querySelector("[data-main-photo]");
  document.querySelectorAll("[data-thumb]").forEach((a) => {
    a.addEventListener("click", (e) => {
      if (!main) return;
      e.preventDefault();
      main.src = a.dataset.thumb;
      main.alt = a.dataset.alt || "";
      document.querySelectorAll("[data-thumb]").forEach((x) => x.removeAttribute("aria-current"));
      a.setAttribute("aria-current", "true");
    });
  });

  // ---- Header: the Shop menu closes on Escape, on a click outside it, or after choosing ----
  const shopMenu = document.querySelector(".nav-shop");
  const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (shopMenu) {
    // Closing plays a short exit (CSS) before the menu goes; with reduced motion it just closes.
    let closing = 0;
    const closeMenu = () => {
      if (!shopMenu.open || shopMenu.classList.contains("is-closing")) return;
      if (still) {
        shopMenu.open = false;
        return;
      }
      shopMenu.classList.add("is-closing");
      closing = window.setTimeout(() => {
        shopMenu.open = false;
        shopMenu.classList.remove("is-closing");
      }, 150);
    };
    shopMenu.addEventListener("toggle", () => {
      if (shopMenu.open) {
        window.clearTimeout(closing);
        shopMenu.classList.remove("is-closing");
      }
    });
    shopMenu.querySelector("summary")?.addEventListener("click", (e) => {
      if (!shopMenu.open) return;
      e.preventDefault();
      closeMenu();
    });
    document.addEventListener("click", (e) => {
      if (shopMenu.open && !shopMenu.contains(e.target)) closeMenu();
    });
    shopMenu.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && shopMenu.open) {
        closeMenu();
        shopMenu.querySelector("summary")?.focus();
      }
    });
  }

  // ---- Header: a soft shadow once the page scrolls under it ----
  const hdr = document.querySelector(".hdr");
  if (hdr) {
    let ticking = false;
    const shade = () => {
      ticking = false;
      hdr.classList.toggle("is-stuck", window.scrollY > 4);
    };
    window.addEventListener(
      "scroll",
      () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(shade);
      },
      { passive: true },
    );
    // Not straight away: reading the scroll position now would lay the page out early (slow
    // phones); in the next frame it costs nothing extra.
    requestAnimationFrame(shade);
  }

  // ---- The floating WhatsApp button stays clear of the top banner's controls and the footer ----
  const float = document.querySelector("[data-wa-float]");
  // On phones there is no margin for it, so it also steps aside over product cards and tiles.
  const narrow = window.matchMedia && window.matchMedia("(max-width: 760px)").matches;
  const keepClear = document.querySelectorAll(narrow ? ".cat-hero, .ftr, .grid, .bento, .list-tools, .filters-box" : ".cat-hero, .ftr");
  if (float && keepClear.length && "IntersectionObserver" in window) {
    const inView = new Set();
    const watcher = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) inView.add(e.target);
        else inView.delete(e.target);
      }
      float.classList.toggle("is-clear", inView.size > 0);
    });
    keepClear.forEach((el) => watcher.observe(el));
  }

  // ---- Product lists: filters always open on wider screens ----
  const filtersBox = document.querySelector(".filters-box");
  if (filtersBox && window.matchMedia("(min-width: 901px)").matches) {
    filtersBox.open = true;
    filtersBox.classList.add("filters-auto");
  }

  // ---- Product page: quantity stepper ----
  const qtyBox = document.querySelector("[data-qty]");
  const qtyInput = document.querySelector("[data-qty-input]");
  const qtyMax = () => Math.max(1, Math.min(MAX_QTY, Number(qtyInput?.max) || MAX_QTY));
  const qtyValue = () => Math.max(1, Math.min(qtyMax(), Math.floor(Number(qtyInput?.value)) || 1));
  // "Request order" carries the chosen quantity to the order form.
  const orderLinks = document.querySelectorAll("[data-order-now]");
  const syncOrderNow = () => {
    orderLinks.forEach((link) => {
      const url = new URL(link.href, location.href);
      const q = qtyValue();
      if (q > 1) url.searchParams.set("qty", String(q));
      else url.searchParams.delete("qty");
      link.href = url.pathname + url.search;
    });
  };
  if (qtyBox && qtyInput) {
    qtyBox.hidden = false;
    qtyBox.querySelectorAll("[data-qty-step]").forEach((b) => {
      b.addEventListener("click", () => {
        qtyInput.value = String(Math.max(1, Math.min(qtyMax(), qtyValue() + Number(b.dataset.qtyStep))));
        syncOrderNow();
      });
    });
    qtyInput.addEventListener("input", syncOrderNow);
    qtyInput.addEventListener("change", () => {
      qtyInput.value = String(qtyValue());
      syncOrderNow();
    });
    // The browser may restore a typed quantity on "back".
    syncOrderNow();
  }

  // ---- Order form: the total follows the quantity ----
  const orderQty = document.querySelector("[data-order-qty]");
  const orderTotal = document.querySelector("[data-order-total]");
  if (orderQty && orderTotal) {
    const unit = Number(orderQty.dataset.unit);
    const show = () => {
      const paise = unit * Number(orderQty.value);
      if (!Number.isInteger(paise) || paise <= 0) return;
      orderTotal.textContent = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(paise / 100);
    };
    orderQty.addEventListener("change", show);
  }

  // ---- Product page: "Add to cart" ----
  const originals = new Map();
  document.querySelectorAll("[data-add-to-cart]").forEach((btn) => {
    btn.hidden = false;
    btn.addEventListener("click", () => {
      const v = Number(btn.dataset.variant);
      const c = Number(btn.dataset.colour) || null;
      const max = Math.max(1, Math.min(MAX_QTY, Number(btn.dataset.max) || MAX_QTY));
      if (!Number.isInteger(v) || v <= 0) return;
      const add = qtyInput ? qtyValue() : 1;
      const lines = read();
      const line = lines.find((l) => l.v === v && l.c === c);
      // Each buy area (the box, the phone bar) shows its own confirmation.
      const status = (btn.closest("[data-buy]") ?? document).querySelector("[data-cart-added]");
      // A problem replaces the confirmation's words; success puts them (and the tick) back.
      const say = (message) => {
        if (!status) return;
        status.classList.remove("is-done");
        status.replaceChildren(document.createTextNode(message));
        status.hidden = false;
      };
      if (status && !originals.has(status)) originals.set(status, Array.from(status.childNodes, (node) => node.cloneNode(true)));
      if (line) {
        if (line.q >= max) return say(`You already have the most one request can take (${max}).`);
        line.q = Math.min(line.q + add, max);
      } else if (lines.length >= MAX_LINES) return say(`Your cart is full (${MAX_LINES} items). Order these first.`);
      else lines.push({ v, c, q: Math.min(add, max) });
      // The tick only shows once the cart is really saved.
      if (!write(lines)) return say("This browser could not save your cart. Use Request order instead.");
      if (status) {
        status.replaceChildren(...originals.get(status).map((node) => node.cloneNode(true)));
        status.hidden = false;
        status.classList.remove("is-done");
        void status.offsetWidth; // replay the tick
        status.classList.add("is-done");
      }
    });
  });

  // ---- Order and pre-book forms: one tap sends once ----
  // The server already returns the first result for a repeated uid; this stops the second request.
  document.querySelectorAll("form.order-form").forEach((form) => {
    form.addEventListener("submit", (e) => {
      if (form.dataset.sending) {
        e.preventDefault();
        return;
      }
      form.dataset.sending = "1";
      form.querySelectorAll('button[type="submit"], button:not([type])').forEach((b) => {
        b.setAttribute("aria-disabled", "true");
        b.classList.add("is-sending");
      });
    });
  });
  // Coming back with the browser's Back button: the form can be sent again (same uid, same order).
  window.addEventListener("pageshow", () => {
    document.querySelectorAll("form.order-form[data-sending]").forEach((form) => {
      delete form.dataset.sending;
      form.querySelectorAll(".is-sending").forEach((b) => {
        b.removeAttribute("aria-disabled");
        b.classList.remove("is-sending");
      });
    });
  });

  // ---- Product page (phones): the action bar steps aside while the buy box is on screen ----
  const buyBar = document.querySelector("[data-buy-bar]");
  const buyBox = document.querySelector(".buy-box");
  if (buyBar && buyBox && "IntersectionObserver" in window) {
    new IntersectionObserver(([e]) => buyBar.classList.toggle("is-away", e.isIntersecting)).observe(buyBox);
  }

  // ---- Order confirmation: drop what was just ordered ----
  const ordered = document.querySelector("[data-ordered]");
  if (ordered) {
    const ids = new Set(ordered.dataset.ordered.split(",").map(Number));
    write(read().filter((l) => !ids.has(l.v)));
  }

  // ---- Cart page ----
  const list = document.querySelector("[data-cart-lines]");
  if (list) {
    const form = document.querySelector("[data-cart-form]");
    const field = document.querySelector("[data-cart-field]");
    const submit = document.querySelector("[data-cart-submit]");
    const empty = document.querySelector("[data-cart-empty]");
    const loading = document.querySelector("[data-cart-loading]");
    const totalRow = document.querySelector("[data-cart-total-row]");
    const total = document.querySelector("[data-cart-total]");

    const el = (tag, cls, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text !== undefined) e.textContent = text;
      return e;
    };

    const render = async () => {
      const lines = read();
      field.value = lines.length ? JSON.stringify(lines) : "";
      if (!lines.length) {
        list.replaceChildren();
        empty.hidden = false;
        form.hidden = true;
        totalRow.hidden = true;
        return;
      }
      empty.hidden = true;
      form.hidden = false;
      loading.hidden = false;
      let data;
      try {
        const q = lines.map((l) => `${l.v}.${l.c || 0}.${l.q}`).join(",");
        const res = await fetch(`/cart/data?l=${encodeURIComponent(q)}`, { headers: { Accept: "application/json" } });
        if (!res.ok) throw new Error(String(res.status));
        data = await res.json();
      } catch {
        loading.textContent = "Could not load prices. Check your connection and reload the page.";
        return;
      }
      loading.hidden = true;
      let blocked = false;
      list.replaceChildren(
        ...data.lines.map((line, i) => {
          const li = el("li", line.ok ? "cart-line" : "cart-line cart-line-bad");
          const pic = el("span", "cart-pic");
          if (line.imageSrc) {
            const img = el("img");
            img.src = line.imageSrc;
            img.alt = "";
            img.width = 96;
            img.height = 96;
            img.loading = "lazy";
            pic.append(img);
          }
          const name = el("span", "cart-name");
          if (line.productSlug) {
            const a = el("a", "", line.productName);
            a.href = `/products/${encodeURIComponent(line.productSlug)}`;
            name.append(a);
          } else name.append(el("span", "", line.productName));
          const choice = [line.variantLabel, line.colourName].filter(Boolean).join(", ");
          if (choice) name.append(el("small", "", choice));
          if (line.unitText) name.append(el("small", "", `${line.unitText} each`));
          if (line.problem) {
            blocked = true;
            name.append(el("small", "error", line.problem));
          }

          const qtyWrap = el("span", "cart-qty");
          const limit = line.limit ?? line.stock;
          if (line.productSlug && limit > 0) {
            const label = el("label", "sr", `Quantity of ${line.productName}`);
            const id = `qty-${i}`;
            label.htmlFor = id;
            const sel = el("select");
            sel.id = id;
            const max = Math.max(lines[i].q, Math.min(MAX_QTY, limit));
            for (let n = 1; n <= max; n++) {
              const o = el("option", "", String(n));
              o.value = String(n);
              if (n === lines[i].q) o.selected = true;
              sel.append(o);
            }
            sel.addEventListener("change", () => {
              const now = read();
              if (now[i]) now[i].q = Number(sel.value);
              write(now);
              render();
            });
            qtyWrap.append(label, sel);
          }
          const remove = el("button", "cart-remove", "Remove");
          remove.type = "button";
          remove.setAttribute("aria-label", `Remove ${line.productName} from cart`);
          remove.addEventListener("click", () => {
            const now = read();
            now.splice(i, 1);
            write(now);
            render();
          });
          qtyWrap.append(remove);

          li.append(pic, name, qtyWrap, el("strong", "cart-price", line.lineText));
          return li;
        }),
      );
      total.textContent = data.totalText;
      totalRow.hidden = false;
      // The same estimate beside the submit button.
      document.querySelectorAll("[data-cart-total-copy]").forEach((el) => (el.textContent = data.totalText));
      submit.disabled = blocked;
      submit.title = blocked ? "Remove or change the items marked above first." : "";
    };

    render();
    // Another tab changed the cart: show the same thing here.
    window.addEventListener("storage", (e) => {
      if (e.key === KEY) render();
    });
  }

  showCount(read());
})();
