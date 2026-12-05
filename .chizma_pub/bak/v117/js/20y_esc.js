/* ================= Esc — belgilangan obyektdan chiqish (Blender'dagi Alt+A kabi) ================= */
window.addEventListener("keydown", e => {
  if (e.key !== "Escape" || e.ctrlKey || e.altKey || e.metaKey) return;
  const a = document.activeElement; if (kbText(a)) return;
  if (opMode || (typeof TF !== "undefined" && TF.on) || viewMode !== "free") return;
  const any = selected || (typeof MOD !== "undefined" && MOD.sel) || (typeof MS !== "undefined" && MS.items.length) || camSel >= 0;
  if (!any) return;
  e.preventDefault();
  if (typeof MS !== "undefined") msSet([], true);
  if (typeof modSelect === "function" && MOD.sel) modSelect(null);
  select(null);
  if (camSel >= 0) selectCam(-1);
  if (a && a !== document.body && a.blur) a.blur();
});
