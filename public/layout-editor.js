(() => {
  const storageKey = "livelens-visual-layout-v1";
  const toolbar = document.getElementById("layoutToolbar");
  const editButton = document.getElementById("editLayout");
  const saveButton = document.getElementById("saveLayout");
  const resetButton = document.getElementById("resetLayout");
  const doneButton = document.getElementById("finishLayout");
  const hint = document.getElementById("layoutHint");
  if (!toolbar || !editButton) return;

  const selectors = [
    "header .brand-mark", "header .eyebrow", "header h1", "header .sub",
    "header .start-disclaimer", ".panel", ".panel button", "footer"
  ];
  let items = [];
  let editing = false;

  function collectItems() {
    items = [];
    selectors.forEach(selector => document.querySelectorAll(selector).forEach(el => {
      if (el.closest("#layoutToolbar") || el.dataset.layoutItem) return;
      el.dataset.layoutItem = "true";
      el.dataset.layoutKey = "item-" + items.length;
      const handle = document.createElement("span");
      handle.className = "layout-resize-handle";
      handle.setAttribute("aria-label", "Resize element");
      handle.title = "Drag to resize";
      el.appendChild(handle);
      items.push(el);
      handle.addEventListener("pointerdown", event => startGesture(event, el, true));
      el.addEventListener("pointerdown", event => {
        if (event.target === handle || !editing) return;
        startGesture(event, el, false);
      });
    }));
  }

  function startGesture(event, el, resizing) {
    if (!editing || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX, startY = event.clientY;
    const rect = el.getBoundingClientRect();
    const startWidth = rect.width, startHeight = rect.height;
    const transform = getComputedStyle(el).transform;
    let x = 0, y = 0;
    if (transform && transform !== "none") {
      const matrix = new DOMMatrixReadOnly(transform);
      x = matrix.m41; y = matrix.m42;
    }
    el.setPointerCapture?.(event.pointerId);
    const move = e => {
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (resizing) {
        el.style.width = Math.max(90, startWidth + dx) + "px";
        el.style.minHeight = Math.max(35, startHeight + dy) + "px";
      } else {
        el.style.transform = "translate(" + (x + dx) + "px," + (y + dy) + "px)";
      }
    };
    const stop = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", stop);
      el.removeEventListener("pointercancel", stop);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", stop);
    el.addEventListener("pointercancel", stop);
  }

  function setEditing(value) {
    editing = value;
    document.body.classList.toggle("layout-editing", value);
    saveButton.hidden = !value;
    resetButton.hidden = !value;
    doneButton.hidden = !value;
    editButton.hidden = value;
    hint.textContent = value
      ? "Drag an item to move it · Drag its blue corner to resize"
      : "Arrange page elements visually";
  }

  function snapshot() {
    return items.map(el => ({
      key: el.dataset.layoutKey,
      transform: el.style.transform || "",
      width: el.style.width || "",
      minHeight: el.style.minHeight || ""
    }));
  }

  function applyLayout(data) {
    if (!Array.isArray(data)) return;
    data.forEach(saved => {
      const el = items.find(item => item.dataset.layoutKey === saved.key);
      if (!el) return;
      el.style.transform = saved.transform || "";
      el.style.width = saved.width || "";
      el.style.minHeight = saved.minHeight || "";
    });
  }

  document.addEventListener("click", event => {\n    if (editing && !event.target.closest("#layoutToolbar")) {\n      event.preventDefault();\n      event.stopImmediatePropagation();\n    }\n  }, true);\n\n  editButton.addEventListener("click", () => setEditing(true));
  saveButton.addEventListener("click", () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(snapshot()));
      hint.textContent = "Layout saved on this device ✓";
    } catch (error) {
      hint.textContent = "Could not save layout in this browser.";
    }
  });
  resetButton.addEventListener("click", () => {
    items.forEach(el => {
      el.style.transform = "";
      el.style.width = "";
      el.style.minHeight = "";
    });
    try { localStorage.removeItem(storageKey); } catch (_) {}
    hint.textContent = "Layout reset to default.";
  });
  doneButton.addEventListener("click", () => setEditing(false));

  collectItems();
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) applyLayout(JSON.parse(saved));
  } catch (_) {}
})();