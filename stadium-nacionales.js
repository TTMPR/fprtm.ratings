(() => {
  const hideAfter = Date.parse("2026-12-14T00:00:00-04:00");
  if (Date.now() >= hideAfter) return;

  const link = document.getElementById("stadium-home-link");
  if (link) link.hidden = false;
  const dialog = document.getElementById("stadium-nacionales");
  if (!dialog || typeof dialog.showModal !== "function") return;

  const seenKey = "ttmpr-nacionales-stadium-part1-v1";
  try {
    if (sessionStorage.getItem(seenKey)) return;
  } catch {
    // The public link should still work with storage disabled.
  }
  dialog.addEventListener("close", () => {
    try { sessionStorage.setItem(seenKey, "1"); } catch {}
    link?.focus({ preventScroll: true });
  }, { once: true });
  dialog.showModal();
})();
