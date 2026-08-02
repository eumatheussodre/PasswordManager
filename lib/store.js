// Storage layer for the Cofre Local extension.
//
// PROTÓTIPO: entries are stored UNENCRYPTED in chrome.storage.local. This is a
// deliberate choice for a study prototype. To harden later, encrypt `entries`
// with a key derived from a master password (PBKDF2 + AES-GCM via Web Crypto)
// inside save()/load() — the rest of the app doesn't need to change.

const STORAGE_KEY = "cofre_entries";

/**
 * A simple, collision-resistant id without relying on crypto.randomUUID
 * (kept dependency-free and predictable for a prototype).
 */
function makeId() {
  return "e_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
}

/**
 * Convert a parsed LastPass CSV row into an internal entry.
 * @param {Object} row
 * @returns {Object}
 */
function rowToEntry(row) {
  return {
    id: makeId(),
    name: row.name || row.url || "(sem nome)",
    url: row.url || "",
    username: row.username || "",
    password: row.password || "",
    totp: row.totp || "",
    extra: row.extra || "",
    grouping: row.grouping || "",
    fav: row.fav === "1" || row.fav === 1 || row.fav === true,
  };
}

// True when running inside a real extension; false when the file is just
// opened in a browser tab (used only so the UI can be previewed standalone).
const hasChromeStorage =
  typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;

/**
 * Load all entries.
 * @returns {Promise<Object[]>}
 */
function loadEntries() {
  return new Promise((resolve) => {
    if (hasChromeStorage) {
      chrome.storage.local.get([STORAGE_KEY], (result) => {
        resolve(Array.isArray(result[STORAGE_KEY]) ? result[STORAGE_KEY] : []);
      });
      return;
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      resolve(Array.isArray(parsed) ? parsed : []);
    } catch {
      resolve([]);
    }
  });
}

/**
 * Persist all entries.
 * @param {Object[]} entries
 * @returns {Promise<void>}
 */
function saveEntries(entries) {
  return new Promise((resolve) => {
    if (hasChromeStorage) {
      chrome.storage.local.set({ [STORAGE_KEY]: entries }, () => resolve());
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch {
      /* ignore quota errors in preview mode */
    }
    resolve();
  });
}

window.CofreStore = { STORAGE_KEY, makeId, rowToEntry, loadEntries, saveEntries };
