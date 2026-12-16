// Today's offer pop-up: opens the closed <dialog> the page carries, once per visit (browser
// session) for each version of the offer. Closing it, or following its button, counts as seen.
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
  // A moment after the page appears, so it doesn't fight the first look at the page.
  setTimeout(() => {
    if (!dialog.open && document.visibilityState !== "hidden") dialog.showModal();
  }, 1200);
})();
