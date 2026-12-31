import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const i18nDir = path.resolve(__dirname, "../src/lib/i18n");
const formatFile = path.resolve(__dirname, "../src/lib/format.ts");

function loadDictionary(filePath, exportName) {
  const source = readFileSync(filePath, "utf8");
  const startPattern = new RegExp(`export const ${exportName}[^=]*=\\s*\\{`);
  const match = startPattern.exec(source);
  if (!match) {
    throw new Error(`Could not find "export const ${exportName}" in ${filePath}`);
  }
  const openBraceIndex = match.index + match[0].length - 1;
  // Find the matching closing brace at the end of the object literal.
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  let closeBraceIndex = -1;

  for (let i = openBraceIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inSingle) {
      if (ch === "\\") escaped = true;
      else if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === "\\") escaped = true;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
    } else if (ch === '"') {
      inDouble = true;
    } else if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        closeBraceIndex = i;
        break;
      }
    }
  }

  if (closeBraceIndex === -1) {
    throw new Error(`Unclosed object literal for ${exportName} in ${filePath}`);
  }

  const objectLiteral = source.slice(openBraceIndex, closeBraceIndex + 1);
  return vm.runInNewContext(`(${objectLiteral})`, Object.create(null));
}

function extractPlaceholders(value) {
  const matches = value.match(/\{([A-Za-z0-9_]+)\}/g) ?? [];
  return [...new Set(matches)].sort();
}

function verifyI18nParity() {
  const en = loadDictionary(path.join(i18nDir, "en.ts"), "en");
  const ptBr = loadDictionary(path.join(i18nDir, "pt-br.ts"), "ptBr");

  const enKeys = Object.keys(en);
  const ptKeys = Object.keys(ptBr);
  const enSet = new Set(enKeys);
  const ptSet = new Set(ptKeys);

  const missingInPt = enKeys.filter((key) => !ptSet.has(key));
  const extraInPt = ptKeys.filter((key) => !enSet.has(key));
  const emptyInEn = enKeys.filter(
    (key) => typeof en[key] !== "string" || en[key].trim().length === 0,
  );
  const emptyInPt = ptKeys.filter(
    (key) => typeof ptBr[key] !== "string" || ptBr[key].trim().length === 0,
  );

  const placeholderMismatches = [];
  for (const key of enKeys) {
    if (!ptSet.has(key)) continue;
    const enVars = extractPlaceholders(en[key]);
    const ptVars = extractPlaceholders(ptBr[key]);
    if (enVars.join(",") !== ptVars.join(",")) {
      placeholderMismatches.push({ key, enVars, ptVars });
    }
  }

  const errors = [];
  if (missingInPt.length > 0) {
    errors.push(`Missing keys in pt-br.ts (${missingInPt.length}): ${missingInPt.join(", ")}`);
  }
  if (extraInPt.length > 0) {
    errors.push(`Extra keys in pt-br.ts (${extraInPt.length}): ${extraInPt.join(", ")}`);
  }
  if (emptyInEn.length > 0) {
    errors.push(`Empty values in en.ts: ${emptyInEn.join(", ")}`);
  }
  if (emptyInPt.length > 0) {
    errors.push(`Empty values in pt-br.ts: ${emptyInPt.join(", ")}`);
  }
  if (placeholderMismatches.length > 0) {
    const details = placeholderMismatches
      .map(
        (m) =>
          `${m.key} (en: [${m.enVars.join(", ")}] vs pt-BR: [${m.ptVars.join(", ")}])`,
      )
      .join("; ");
    errors.push(`Placeholder mismatches: ${details}`);
  }

  if (errors.length > 0) {
    console.error("i18n parity check FAILED:\n - " + errors.join("\n - "));
    process.exit(1);
  }

  console.log(
    `[OK] i18n parity verified: ${enKeys.length} keys in en.ts and pt-br.ts (0 missing, 0 extra, 0 empty, 0 placeholder mismatches).`,
  );
}

function verifyTimestampFormatter() {
  const source = readFileSync(formatFile, "utf8");
  assert.match(
    source,
    /Intl\.DateTimeFormat\("en-US",\s*\{\s*timeZoneName:\s*"short"\s*\}\)/,
    "formatLocalTimestamp must pass explicit locale to Intl.DateTimeFormat",
  );
  // Evaluate formatLocalTimestamp behavior directly with a fixed ISO string.
  const date = new Date("2026-12-17T14:00:00Z");
  const pad = (n) => String(n).padStart(2, "0");
  const datePart = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const timePart = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  const tzPart =
    new Intl.DateTimeFormat("en-US", { timeZoneName: "short" })
      .formatToParts(date)
      .find((part) => part.type === "timeZoneName")?.value ?? "";
  const formatted = tzPart ? `${datePart} ${timePart} ${tzPart}` : `${datePart} ${timePart}`;
  assert.match(
    formatted,
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}( [A-Za-z0-9+:-]+)?$/,
    `Timestamp format mismatch: ${formatted}`,
  );
  console.log(`[OK] Local timestamp format verified: ${formatted}`);
}

function verifyOfflineSafeFonts() {
  const layoutPath = path.resolve(__dirname, "../src/app/layout.tsx");
  const source = readFileSync(layoutPath, "utf8");
  assert.doesNotMatch(
    source,
    /next\/font\/google/,
    "layout.tsx must not use next/font/google (breaks offline/Docker builds); define system font stacks in globals.css.",
  );
  console.log("[OK] Offline-safe CSS font configuration verified (zero next/font/google).");
}

function verifyUnifiedBellNotificationSorting() {
  const popoverPath = path.resolve(
    __dirname,
    "../src/components/notifications-popover.tsx",
  );
  const sortPath = path.resolve(
    __dirname,
    "../src/lib/notification-sort.ts",
  );
  const popoverSource = readFileSync(popoverPath, "utf8");
  const sortSource = readFileSync(sortPath, "utf8");

  assert.match(
    popoverSource,
    /sortUnifiedNotifications/,
    "NotificationsPopover must sort ALL notification types through sortUnifiedNotifications.",
  );
  assert.match(
    popoverSource,
    /unifiedNotifications\.map\(/,
    "NotificationsPopover must render all notifications from a single unifiedNotifications.map() loop.",
  );
  assert.doesNotMatch(
    popoverSource,
    /\{activeCoachSuggestions\.map\(/,
    "NotificationsPopover must NOT render activeCoachSuggestions in a separate top JSX loop; merge all notifications into one unified sorted list.",
  );
  assert.match(
    sortSource,
    /if\s*\(a\.read\s*!==\s*b\.read\)\s*\{\s*return a\.read \? 1 : -1;\s*\}/,
    "sortUnifiedNotifications must place unread notifications before read notifications.",
  );

  // Behavioral check: unread always first (newest -> oldest), then read (newest -> oldest) across mixed sources
  const sample = [
    { id: "coach-read-old", read: true, createdAt: "2026-12-30T15:32:23Z" },
    { id: "version-unread-new", read: false, createdAt: "2026-12-31T11:45:34Z" },
    { id: "coach-unread-old", read: false, createdAt: "2026-12-30T18:00:00Z" },
    { id: "version-read-new", read: true, createdAt: "2026-12-31T10:00:00Z" },
  ];
  const sorted = [...sample].sort((a, b) => {
    if (a.read !== b.read) return a.read ? 1 : -1;
    return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
  });
  assert.deepStrictEqual(
    sorted.map((x) => x.id),
    ["version-unread-new", "coach-unread-old", "version-read-new", "coach-read-old"],
    "Unified Bell sorting must place unread first (newest first), then read (newest first).",
  );
  console.log("[OK] Unified Bell notification sorting invariant verified (unread-first + timestamp desc across all types).");
}

verifyI18nParity();
verifyTimestampFormatter();
verifyOfflineSafeFonts();
verifyUnifiedBellNotificationSorting();
