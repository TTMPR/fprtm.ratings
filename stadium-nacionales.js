(() => {
  const hideAfter = Date.parse("2026-12-14T00:00:00-04:00");
  if (Date.now() >= hideAfter) return;

  const link = document.getElementById("stadium-home-link");
  if (link) link.hidden = false;
  const dialog = document.getElementById("stadium-nacionales");
  if (!dialog || typeof dialog.showModal !== "function") return;

  dialog.addEventListener("close", () => {
    link?.focus({ preventScroll: true });
  }, { once: true });
  dialog.showModal();
})();
