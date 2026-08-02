// Popup logic for Cofre Local.
// Depends on lib/csv.js (window.CofreCSV) and lib/store.js (window.CofreStore).

(function () {
  const { parseCSV, entriesToLastPassCSV } = window.CofreCSV;
  const { rowToEntry, loadEntries, saveEntries, makeId } = window.CofreStore;

  const els = {
    list: document.getElementById("list"),
    count: document.getElementById("count"),
    search: document.getElementById("search"),
    fileInput: document.getElementById("file-input"),
    btnImport: document.getElementById("btn-import"),
    btnExport: document.getElementById("btn-export"),
    btnAdd: document.getElementById("btn-add"),
    btnManager: document.getElementById("btn-manager"),
    toast: document.getElementById("toast"),
    // modal
    modal: document.getElementById("modal"),
    modalTitle: document.getElementById("modal-title"),
    fId: document.getElementById("f-id"),
    fName: document.getElementById("f-name"),
    fUrl: document.getElementById("f-url"),
    fUsername: document.getElementById("f-username"),
    fPassword: document.getElementById("f-password"),
    modalSave: document.getElementById("modal-save"),
    modalCancel: document.getElementById("modal-cancel"),
  };

  let entries = [];
  let filter = "";

  // ---------- Helpers ----------
  function toast(msg, isError) {
    els.toast.textContent = msg;
    els.toast.classList.toggle("err", !!isError);
    els.toast.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => els.toast.classList.remove("show"), 1800);
  }

  function initials(entry) {
    const base = (entry.name || entry.url || "?").replace(/^https?:\/\//, "");
    const letter = base.trim().charAt(0);
    return letter ? letter.toUpperCase() : "?";
  }

  function hostOf(url) {
    if (!url) return "";
    try {
      return new URL(url.includes("://") ? url : "https://" + url).hostname;
    } catch {
      return url;
    }
  }

  async function copy(text, label) {
    try {
      await navigator.clipboard.writeText(text || "");
      toast((label || "Copiado") + " ✓");
    } catch {
      toast("Não foi possível copiar", true);
    }
  }

  function matches(entry, q) {
    if (!q) return true;
    const hay = [entry.name, entry.url, entry.username, entry.grouping]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  }

  // ---------- Rendering ----------
  function render() {
    const q = filter.trim().toLowerCase();
    const visible = entries.filter((e) => matches(e, q));

    els.count.textContent =
      entries.length + (entries.length === 1 ? " item" : " itens");

    if (entries.length === 0) {
      els.list.innerHTML = `
        <div class="empty">
          <div class="big">🔐</div>
          <p>Nenhuma senha ainda.<br/>Importe seu CSV do LastPass para começar.</p>
          <button class="primary" id="empty-import">⬆️ Importar CSV</button>
        </div>`;
      document
        .getElementById("empty-import")
        .addEventListener("click", () => els.fileInput.click());
      return;
    }

    if (visible.length === 0) {
      els.list.innerHTML = `<div class="empty"><p>Nada encontrado para "<b>${escapeHtml(
        filter
      )}</b>".</p></div>`;
      return;
    }

    els.list.innerHTML = visible.map(entryHtml).join("");
    wireEntryEvents();
  }

  function entryHtml(e) {
    const host = hostOf(e.url);
    return `
      <div class="entry" data-id="${e.id}">
        <div class="entry-head">
          <div class="favicon">${escapeHtml(initials(e))}</div>
          <div class="entry-title" data-toggle>
            <div class="name">${escapeHtml(e.name || host || "(sem nome)")}</div>
            <div class="sub">${escapeHtml(e.username || host || "")}</div>
          </div>
          <div class="entry-actions">
            <button class="icon ghost" data-act="copy-user" title="Copiar usuário">👤</button>
            <button class="icon ghost" data-act="copy-pass" title="Copiar senha">🔑</button>
            <button class="icon ghost" data-act="toggle" title="Detalhes">▾</button>
          </div>
        </div>
        <div class="entry-body">
          <div class="field">
            <label>Usuário</label>
            <span class="val">${escapeHtml(e.username || "—")}</span>
            <button class="icon ghost" data-act="copy-user">Copiar</button>
          </div>
          <div class="field">
            <label>Senha</label>
            <span class="val secret" data-pass="hidden">••••••••</span>
            <button class="icon ghost" data-act="reveal">👁</button>
            <button class="icon ghost" data-act="copy-pass">Copiar</button>
          </div>
          ${
            e.url
              ? `<div class="field">
                   <label>Site</label>
                   <a class="val" href="${escapeAttr(e.url)}" target="_blank" rel="noopener">${escapeHtml(
                  e.url
                )}</a>
                 </div>`
              : ""
          }
          <div class="field">
            <label></label>
            <button class="ghost" data-act="edit">✏️ Editar</button>
            <button class="danger" data-act="delete">🗑 Excluir</button>
          </div>
        </div>
      </div>`;
  }

  function wireEntryEvents() {
    els.list.querySelectorAll(".entry").forEach((node) => {
      const id = node.getAttribute("data-id");
      const entry = entries.find((e) => e.id === id);
      if (!entry) return;

      const toggle = () => node.classList.toggle("open");
      node.querySelector("[data-toggle]").addEventListener("click", toggle);

      node.querySelectorAll("[data-act]").forEach((btn) => {
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const act = btn.getAttribute("data-act");
          if (act === "toggle") return toggle();
          if (act === "copy-user") return copy(entry.username, "Usuário");
          if (act === "copy-pass") return copy(entry.password, "Senha");
          if (act === "reveal") {
            const val = node.querySelector("[data-pass]");
            const hidden = val.getAttribute("data-pass") === "hidden";
            val.textContent = hidden ? entry.password || "—" : "••••••••";
            val.setAttribute("data-pass", hidden ? "shown" : "hidden");
            val.classList.toggle("secret", !hidden);
            btn.textContent = hidden ? "🙈" : "👁";
          }
          if (act === "edit") return openModal(entry);
          if (act === "delete") return removeEntry(entry);
        });
      });
    });
  }

  // ---------- Data ops ----------
  async function refresh() {
    entries = await loadEntries();
    entries.sort((a, b) => (a.name || "").localeCompare(b.name || "", "pt-BR"));
    render();
  }

  async function removeEntry(entry) {
    if (!confirm(`Excluir "${entry.name || entry.url}"?`)) return;
    entries = entries.filter((e) => e.id !== entry.id);
    await saveEntries(entries);
    render();
    toast("Excluído");
  }

  async function importCSV(file) {
    const text = await file.text();
    let parsed;
    try {
      parsed = parseCSV(text);
    } catch (err) {
      return toast("CSV inválido", true);
    }
    if (!parsed.rows.length) return toast("CSV vazio ou sem linhas", true);

    // Accept LastPass header; be lenient about extra/missing columns.
    const newOnes = parsed.rows
      .filter((r) => (r.password || r.username || r.url || r.name))
      .map(rowToEntry);

    if (!newOnes.length) return toast("Nenhuma senha encontrada no arquivo", true);

    entries = entries.concat(newOnes);
    await saveEntries(entries);
    await refresh();
    toast(`${newOnes.length} senha(s) importada(s) ✓`);
  }

  function exportCSV() {
    if (!entries.length) return toast("Nada para exportar", true);
    const csv = entriesToLastPassCSV(entries);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cofre-local-export.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Exportado (texto claro) ✓");
  }

  // ---------- Modal ----------
  function openModal(entry) {
    const isEdit = !!entry;
    els.modalTitle.textContent = isEdit ? "Editar senha" : "Adicionar senha";
    els.fId.value = isEdit ? entry.id : "";
    els.fName.value = isEdit ? entry.name || "" : "";
    els.fUrl.value = isEdit ? entry.url || "" : "";
    els.fUsername.value = isEdit ? entry.username || "" : "";
    els.fPassword.value = isEdit ? entry.password || "" : "";
    els.modal.classList.add("show");
    els.fName.focus();
  }

  function closeModal() {
    els.modal.classList.remove("show");
  }

  async function saveModal() {
    const id = els.fId.value;
    const data = {
      name: els.fName.value.trim(),
      url: els.fUrl.value.trim(),
      username: els.fUsername.value.trim(),
      password: els.fPassword.value,
    };
    if (!data.name && !data.url && !data.username) {
      return toast("Preencha ao menos um campo", true);
    }
    if (id) {
      const e = entries.find((x) => x.id === id);
      if (e) Object.assign(e, data);
    } else {
      entries.push({ id: makeId(), totp: "", extra: "", grouping: "", fav: false, ...data });
    }
    await saveEntries(entries);
    closeModal();
    await refresh();
    toast(id ? "Salvo ✓" : "Adicionado ✓");
  }

  // ---------- Escaping ----------
  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function escapeAttr(s) {
    return escapeHtml(s).replace(/'/g, "&#39;");
  }

  // ---------- Wire up ----------
  els.search.addEventListener("input", (e) => {
    filter = e.target.value;
    render();
  });
  els.btnImport.addEventListener("click", () => els.fileInput.click());
  els.fileInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (file) importCSV(file);
    e.target.value = "";
  });
  els.btnExport.addEventListener("click", exportCSV);
  els.btnAdd.addEventListener("click", () => openModal(null));
  els.btnManager.addEventListener("click", () => {
    if (chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
  });
  els.modalCancel.addEventListener("click", closeModal);
  els.modalSave.addEventListener("click", saveModal);
  els.modal.addEventListener("click", (e) => {
    if (e.target === els.modal) closeModal();
  });

  refresh();
})();
