// Full-page manager for Cofre Local.
// Depends on lib/csv.js (window.CofreCSV) and lib/store.js (window.CofreStore).

(function () {
  const { parseCSV, entriesToLastPassCSV } = window.CofreCSV;
  const { rowToEntry, loadEntries, saveEntries, makeId } = window.CofreStore;

  const els = {
    tableWrap: document.getElementById("table-wrap"),
    count: document.getElementById("count"),
    search: document.getElementById("search"),
    fileInput: document.getElementById("file-input"),
    btnImport: document.getElementById("btn-import"),
    btnExport: document.getElementById("btn-export"),
    btnAdd: document.getElementById("btn-add"),
    btnClear: document.getElementById("btn-clear"),
    toast: document.getElementById("toast"),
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
  const revealed = new Set();

  function toast(msg, isError) {
    els.toast.textContent = msg;
    els.toast.classList.toggle("err", !!isError);
    els.toast.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => els.toast.classList.remove("show"), 1800);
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
    return [entry.name, entry.url, entry.username, entry.grouping]
      .join(" ")
      .toLowerCase()
      .includes(q);
  }

  function render() {
    const q = filter.trim().toLowerCase();
    const visible = entries.filter((e) => matches(e, q));
    els.count.textContent =
      entries.length + (entries.length === 1 ? " item" : " itens");

    if (entries.length === 0) {
      els.tableWrap.innerHTML = `
        <div class="empty">
          <div class="big">🔐</div>
          <p>Cofre vazio. Importe seu CSV do LastPass ou adicione manualmente.</p>
        </div>`;
      return;
    }

    const rows = visible
      .map((e) => {
        const shown = revealed.has(e.id);
        return `
        <tr data-id="${e.id}">
          <td>${escapeHtml(e.name || "—")}</td>
          <td class="mono">${
            e.url
              ? `<a href="${escapeAttr(e.url)}" target="_blank" rel="noopener">${escapeHtml(
                  e.url
                )}</a>`
              : "—"
          }</td>
          <td class="mono">${escapeHtml(e.username || "—")}</td>
          <td class="mono">${shown ? escapeHtml(e.password || "—") : "••••••••"}</td>
          <td style="white-space:nowrap">
            <button class="icon ghost" data-act="reveal" title="Mostrar/ocultar">${
              shown ? "🙈" : "👁"
            }</button>
            <button class="icon ghost" data-act="copy-pass" title="Copiar senha">🔑</button>
            <button class="icon ghost" data-act="edit" title="Editar">✏️</button>
            <button class="icon danger" data-act="delete" title="Excluir">🗑</button>
          </td>
        </tr>`;
      })
      .join("");

    els.tableWrap.innerHTML = `
      <table class="grid">
        <thead>
          <tr><th>Nome</th><th>Site</th><th>Usuário</th><th>Senha</th><th></th></tr>
        </thead>
        <tbody>${rows || `<tr><td colspan="5" class="hint">Nada encontrado.</td></tr>`}</tbody>
      </table>`;

    els.tableWrap.querySelectorAll("tr[data-id]").forEach((tr) => {
      const id = tr.getAttribute("data-id");
      const entry = entries.find((e) => e.id === id);
      if (!entry) return;
      tr.querySelectorAll("[data-act]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const act = btn.getAttribute("data-act");
          if (act === "reveal") {
            revealed.has(id) ? revealed.delete(id) : revealed.add(id);
            render();
          }
          if (act === "copy-pass") copy(entry.password, "Senha");
          if (act === "edit") openModal(entry);
          if (act === "delete") removeEntry(entry);
        });
      });
    });
  }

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

  async function clearAll() {
    if (!entries.length) return;
    if (!confirm("Isso apaga TODAS as senhas do cofre. Continuar?")) return;
    entries = [];
    await saveEntries(entries);
    render();
    toast("Cofre esvaziado");
  }

  async function importCSV(file) {
    const text = await file.text();
    let parsed;
    try {
      parsed = parseCSV(text);
    } catch {
      return toast("CSV inválido", true);
    }
    const newOnes = parsed.rows
      .filter((r) => r.password || r.username || r.url || r.name)
      .map(rowToEntry);
    if (!newOnes.length) return toast("Nenhuma senha encontrada no arquivo", true);
    entries = entries.concat(newOnes);
    await saveEntries(entries);
    await refresh();
    toast(`${newOnes.length} senha(s) importada(s) ✓`);
  }

  function exportCSV() {
    if (!entries.length) return toast("Nada para exportar", true);
    const blob = new Blob([entriesToLastPassCSV(entries)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cofre-local-export.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Exportado (texto claro) ✓");
  }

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
  els.btnClear.addEventListener("click", clearAll);
  els.modalCancel.addEventListener("click", closeModal);
  els.modalSave.addEventListener("click", saveModal);
  els.modal.addEventListener("click", (e) => {
    if (e.target === els.modal) closeModal();
  });

  refresh();
})();
