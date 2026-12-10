// The store's cart. It lives in this browser only (localStorage "cart:v1"), as a list of
// { v: variant id, c: colour id or null, q: quantity }. Prices are never stored here: the cart
// page asks /cart/data, and the server prices the order again when it is saved.
// Everything is built with textContent (no innerHTML), as the store's CSP and safety rules require.
// Without this file the site still works: "Order now" orders a single product.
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
  const write = (lines) => {
    try {
      if (lines.length) localStorage.setItem(KEY, JSON.stringify(lines));
      else localStorage.removeItem(KEY);
    } catch {
      /* Private mode or storage full: the cart just won't persist. */
    }
    showCount(lines);
  };

  const showCount = (lines) => {
    const n = lines.reduce((sum, l) => sum + l.q, 0);
    document.querySelectorAll("[data-cart-count]").forEach((el) => {
      el.textContent = n ? String(n) : "";
      el.hidden = n === 0;
      el.setAttribute("aria-label", `${n} ${n === 1 ? "item" : "items"} in cart`);
    });
  };

  // ---- Product page: "Add to cart" ----
  document.querySelectorAll("[data-add-to-cart]").forEach((btn) => {
    btn.hidden = false;
    btn.addEventListener("click", () => {
      const v = Number(btn.dataset.variant);
      const c = Number(btn.dataset.colour) || null;
      const max = Math.max(1, Math.min(MAX_QTY, Number(btn.dataset.max) || MAX_QTY));
      if (!Number.isInteger(v) || v <= 0) return;
      const lines = read();
      const line = lines.find((l) => l.v === v && l.c === c);
      const status = document.querySelector("[data-cart-added]");
      if (line) line.q = Math.min(line.q + 1, max);
      else if (lines.length >= MAX_LINES) {
        if (status) {
          status.textContent = `Your cart is full (${MAX_LINES} items). Order these first.`;
          status.hidden = false;
        }
        return;
      } else lines.push({ v, c, q: 1 });
      write(lines);
      if (status) status.hidden = false;
    });
  });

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
          if (line.productSlug && line.stock > 0) {
            const label = el("label", "sr", `Quantity of ${line.productName}`);
            const id = `qty-${i}`;
            label.htmlFor = id;
            const sel = el("select");
            sel.id = id;
            const max = Math.max(lines[i].q, Math.min(MAX_QTY, line.stock));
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
