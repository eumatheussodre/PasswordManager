// CSV utilities for the Cofre Local extension.
// Handles the LastPass export format:
//   url,username,password,totp,extra,name,grouping,fav
// The parser is RFC-4180-ish: quoted fields, commas/newlines inside quotes,
// and "" as an escaped double-quote.

/**
 * Parse CSV text into an array of row objects keyed by the header row.
 * @param {string} text
 * @returns {{ headers: string[], rows: Object[] }}
 */
function parseCSV(text) {
  const records = tokenizeCSV(text);
  if (records.length === 0) return { headers: [], rows: [] };

  const headers = records[0].map((h) => h.trim());
  const rows = [];

  for (let i = 1; i < records.length; i++) {
    const record = records[i];
    // Skip fully-empty trailing lines.
    if (record.length === 1 && record[0] === "") continue;
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = record[idx] !== undefined ? record[idx] : "";
    });
    rows.push(obj);
  }

  return { headers, rows };
}

/**
 * Split CSV text into an array of records, each an array of field strings.
 * @param {string} text
 * @returns {string[][]}
 */
function tokenizeCSV(text) {
  const records = [];
  let field = "";
  let record = [];
  let inQuotes = false;
  let i = 0;

  // Normalize newlines outside of the state machine is unsafe (quotes can
  // contain them), so we handle \r\n / \r / \n inline instead.
  while (i < text.length) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += char;
      i++;
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      i++;
      continue;
    }

    if (char === ",") {
      record.push(field);
      field = "";
      i++;
      continue;
    }

    if (char === "\r" || char === "\n") {
      // Consume \r\n as a single line break.
      if (char === "\r" && text[i + 1] === "\n") i++;
      record.push(field);
      records.push(record);
      field = "";
      record = [];
      i++;
      continue;
    }

    field += char;
    i++;
  }

  // Flush the final field/record if the file didn't end with a newline.
  if (field !== "" || record.length > 0) {
    record.push(field);
    records.push(record);
  }

  return records;
}

/**
 * Escape a single CSV field, quoting when it contains a comma, quote or newline.
 * @param {string} value
 * @returns {string}
 */
function escapeCSVField(value) {
  const str = value == null ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

/**
 * Serialize entries back into a LastPass-compatible CSV string.
 * @param {Object[]} entries
 * @returns {string}
 */
function entriesToLastPassCSV(entries) {
  const headers = ["url", "username", "password", "totp", "extra", "name", "grouping", "fav"];
  const lines = [headers.join(",")];
  for (const e of entries) {
    const row = [
      e.url || "",
      e.username || "",
      e.password || "",
      e.totp || "",
      e.extra || "",
      e.name || "",
      e.grouping || "",
      e.fav ? "1" : "0",
    ];
    lines.push(row.map(escapeCSVField).join(","));
  }
  return lines.join("\r\n");
}

// Expose for classic <script> includes (no modules, to keep MV3 simple).
window.CofreCSV = { parseCSV, escapeCSVField, entriesToLastPassCSV };
