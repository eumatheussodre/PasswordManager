// Content script for Cofre Local — autofill on recognized sites.
//
// Runs on every page (see manifest content_scripts). It:
//   1. finds a login form (password field + a username/email field),
//   2. looks up saved entries whose domain matches this page,
//   3. auto-fills when there's exactly one match, and always shows a small
//      "Cofre Local" chip letting the user pick another account.
//
// PROTÓTIPO: entries are read unencrypted from chrome.storage.local. The chip UI
// lives in a Shadow DOM so page styles can't interfere with it.

(function () {
  "use strict";

  const STORAGE_KEY = "cofre_entries";
  const { baseDomain, hostnameOf, sameSite } = CofreDomain;

  let matches = [];
  let currentFields = null; // { user, pass }
  let chipHost = null; // shadow host element
  let lastKey = ""; // dedupe re-renders

  // ---------- Field detection ----------
  function isVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    const style = getComputedStyle(el);
    return style.visibility !== "hidden" && style.display !== "none";
  }

  function findFields() {
    const passwords = Array.from(
      document.querySelectorAll('input[type="password"]')
    ).filter(isVisible);
    if (passwords.length === 0) return null;

    const pass = passwords[0];

    // Find the username field: prefer explicit hints, else the nearest visible
    // text/email input that appears before the password field in the DOM.
    let user =
      document.querySelector(
        'input[autocomplete="username"], input[type="email"], input[name*="user" i], input[name*="email" i], input[id*="user" i], input[id*="email" i]'
      ) || null;

    if (!user || !isVisible(user)) {
      const candidates = Array.from(
        document.querySelectorAll('input[type="text"], input[type="email"], input:not([type])')
      ).filter(isVisible);
      // Choose the last text input that comes before the password field.
      user = null;
      for (const c of candidates) {
        if (c.compareDocumentPosition(pass) & Node.DOCUMENT_POSITION_FOLLOWING) {
          user = c;
        }
      }
    }

    return { user, pass };
  }

  // ---------- Filling ----------
  // Set a value in a way React/Vue controlled inputs will notice.
  function setNativeValue(el, value) {
    if (!el) return;
    const proto = Object.getPrototypeOf(el);
    const desc = Object.getOwnPropertyDescriptor(proto, "value");
    if (desc && desc.set) {
      desc.set.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function fill(entry) {
    if (!currentFields) currentFields = findFields();
    if (!currentFields) return;
    if (currentFields.user && entry.username) {
      currentFields.user.focus();
      setNativeValue(currentFields.user, entry.username);
    }
    if (currentFields.pass && entry.password) {
      currentFields.pass.focus();
      setNativeValue(currentFields.pass, entry.password);
    }
    removeChip();
  }

  // ---------- Chip UI (Shadow DOM) ----------
  function removeChip() {
    if (chipHost && chipHost.parentNode) chipHost.parentNode.removeChild(chipHost);
    chipHost = null;
  }

  function renderChip() {
    if (!currentFields || !currentFields.pass || matches.length === 0) return;
    removeChip();

    chipHost = document.createElement("div");
    chipHost.style.all = "initial";
    chipHost.style.position = "absolute";
    chipHost.style.zIndex = "2147483647";
    const shadow = chipHost.attachShadow({ mode: "open" });

    const anchor = currentFields.user || currentFields.pass;
    const rect = anchor.getBoundingClientRect();
    chipHost.style.top = window.scrollY + rect.bottom + 4 + "px";
    chipHost.style.left = window.scrollX + rect.left + "px";

    const list = matches
      .map(
        (m, i) => `
        <button class="item" data-i="${i}">
          <span class="ico">🔑</span>
          <span class="txt">
            <span class="name">${esc(m.name || m.url || "conta")}</span>
            <span class="user">${esc(m.username || "")}</span>
          </span>
        </button>`
      )
      .join("");

    shadow.innerHTML = `
      <style>
        .box{font-family:"Segoe UI",system-ui,sans-serif;background:#171d2c;color:#e8ecf4;
             border:1px solid #2a3349;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.4);
             min-width:240px;max-width:320px;overflow:hidden}
        .hd{display:flex;align-items:center;gap:6px;padding:8px 10px;font-size:12px;
            font-weight:600;border-bottom:1px solid #2a3349;background:#1e2638}
        .dot{width:14px;height:14px;border-radius:4px;
             background:linear-gradient(135deg,#ff6b5e,#3d6ae0)}
        .grow{flex:1}
        .close{cursor:pointer;color:#96a0b5;border:none;background:none;font-size:14px}
        .item{display:flex;align-items:center;gap:9px;width:100%;text-align:left;
              padding:9px 10px;background:none;border:none;color:#e8ecf4;cursor:pointer;
              font-size:13px;border-bottom:1px solid #202840}
        .item:last-child{border-bottom:none}
        .item:hover{background:#20283c}
        .ico{font-size:14px}
        .txt{display:flex;flex-direction:column;min-width:0}
        .name{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .user{font-size:12px;color:#96a0b5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      </style>
      <div class="box">
        <div class="hd"><span class="dot"></span><span>Cofre Local</span>
          <span class="grow"></span><button class="close" title="Fechar">✕</button></div>
        ${list}
      </div>`;

    shadow.querySelector(".close").addEventListener("click", removeChip);
    shadow.querySelectorAll(".item").forEach((btn) => {
      btn.addEventListener("click", () => fill(matches[+btn.dataset.i]));
    });

    document.body.appendChild(chipHost);
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  // ---------- Orchestration ----------
  function evaluate() {
    const fields = findFields();
    if (!fields) return;
    currentFields = fields;

    const host = location.hostname;
    // Dedup key so a noisy MutationObserver doesn't spam auto-fill.
    const key = host + "|" + matches.map((m) => m.id).join(",");
    if (key === lastKey && chipHost) return;

    if (matches.length === 0) return;

    // Auto-fill when exactly one credential matches this domain.
    if (matches.length === 1 && !fields.pass.value) {
      fill(matches[0]);
    } else {
      renderChip();
    }
    lastKey = key;
  }

  function loadAndRun() {
    chrome.storage.local.get([STORAGE_KEY], (result) => {
      const all = Array.isArray(result[STORAGE_KEY]) ? result[STORAGE_KEY] : [];
      matches = all.filter((e) => sameSite(e.url, location.hostname));
      if (matches.length === 0) return;
      evaluate();
    });
  }

  // Re-evaluate when the DOM changes (SPA login forms appear late).
  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      if (findFields()) evaluate();
    }, 400);
  });

  function start() {
    loadAndRun();
    observer.observe(document.documentElement, { childList: true, subtree: true });
    // Reposition/refresh chip when a password field gains focus.
    document.addEventListener(
      "focusin",
      (e) => {
        if (
          e.target &&
          e.target.matches &&
          e.target.matches('input[type="password"], input[type="email"], input[type="text"]')
        ) {
          if (matches.length > 0 && !chipHost) evaluate();
        }
      },
      true
    );
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
