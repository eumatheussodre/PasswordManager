#!/usr/bin/env node
// PostToolUse hook: bump the extension's patch version on every saved file.
//
// Reads the hook payload (JSON on stdin), and if the edited file lives inside
// the PasswordManager extension folder — but is NOT the manifest itself or a
// file under tools/ — increments manifest.json's patch number (X.Y.Z -> X.Y.Z+1).
//
// Fails safe: any parse/IO problem exits 0 without touching anything, so the
// hook can never block an edit.

const fs = require("fs");
const path = require("path");

const MANIFEST = path.join(__dirname, "..", "manifest.json");

function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (data += chunk));
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", () => resolve(data));
    // Guard against a hung stdin so the hook never blocks an edit.
    setTimeout(() => resolve(data), 2000).unref();
  });
}

async function main() {
  let payload;
  try {
    payload = JSON.parse((await readStdin()) || "{}");
  } catch {
    return; // not valid JSON — nothing to do
  }

  const filePath =
    (payload.tool_input && payload.tool_input.file_path) ||
    (payload.tool_response && payload.tool_response.filePath) ||
    "";
  if (!filePath) return;

  const norm = filePath.replace(/\\/g, "/").toLowerCase();

  // Only react to files inside the extension folder.
  if (!norm.includes("/projetos/passwordmanager/")) return;
  // Don't bump for the manifest itself or for tooling files.
  if (norm.endsWith("/manifest.json")) return;
  if (norm.includes("/passwordmanager/tools/")) return;

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  } catch {
    return;
  }

  const parts = String(manifest.version || "0.0.0").split(".");
  while (parts.length < 3) parts.push("0");
  const patch = parseInt(parts[2], 10);
  parts[2] = String(Number.isFinite(patch) ? patch + 1 : 0);
  const next = parts.slice(0, 3).join(".");
  manifest.version = next;

  try {
    fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  } catch {
    return;
  }

  // Brief confirmation in the Claude Code UI.
  process.stdout.write(
    JSON.stringify({ systemMessage: "🔖 Extensão bump → v" + next, suppressOutput: true })
  );
}

main();
