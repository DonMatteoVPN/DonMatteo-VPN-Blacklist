#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Upstream BEDOLAGA-DEV/VPN-BLACKLIST Sync (100% Reason Preservation)
 *  Outputs:
 *    feeds/bedolaga-upstream.txt  — exact Bedolaga format: <telegram_id> # <причина>
 *    feeds/bedolaga-upstream.json — clean flat map: { "<telegram_id>": "<причина>" }
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const CONFIG_PATH = path.join(ROOT, 'data', 'config.json');
const FEEDS_DIR = path.join(ROOT, 'feeds');
const BEDOLAGA_TXT_PATH = path.join(FEEDS_DIR, 'bedolaga-upstream.txt');
const BEDOLAGA_JSON_PATH = path.join(FEEDS_DIR, 'bedolaga-upstream.json');
fs.mkdirSync(FEEDS_DIR, { recursive: true });

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return fallback;
  }
}

function cleanSingleLine(str) {
  return String(str || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function parseBlacklistLine(rawLine) {
  const trimmed = rawLine.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;

  // Match leading Telegram ID (5-15 digits) + optional separator (#, -, —, |, :, or space) + reason
  const m = trimmed.match(/^(\d{5,15})(?:\s*(?:#|[-—|:]|\s)\s*(.*))?$/);
  if (!m) return null;

  const id = m[1];
  const reason = cleanSingleLine((m[2] || '').replace(/^#+\s*/, ''));
  return { id, reason };
}

const config = readJson(CONFIG_PATH, {});
const upstreamUrl = config.upstreamBlacklistUrl || 'https://raw.githubusercontent.com/BEDOLAGA-DEV/VPN-BLACKLIST/main/blacklist.txt';

async function run() {
  console.log(`Fetching BEDOLAGA-DEV/VPN-BLACKLIST from ${upstreamUrl}...`);
  const res = await fetch(upstreamUrl, {
    headers: { 'User-Agent': 'DonMatteo-VPN-Blacklist-Sync/3.1' },
  });
  if (!res.ok) throw new Error(`Upstream HTTP ${res.status}`);

  const rawText = await res.text();
  const entriesMap = new Map();

  for (const rawLine of rawText.split(/\r?\n/)) {
    const parsed = parseBlacklistLine(rawLine);
    if (!parsed) continue;
    // Keep non-empty reason if duplicate ID appears
    if (!entriesMap.has(parsed.id) || (!entriesMap.get(parsed.id) && parsed.reason)) {
      entriesMap.set(parsed.id, parsed.reason);
    }
  }

  const sortedIds = Array.from(entriesMap.keys()).sort((a, b) => Number(a) - Number(b));
  const nowIso = new Date().toISOString();

  // 1. Exact Bedolaga-compatible TXT file: <telegram_id> # <reason>
  const txtLines = [
    '# DonMatteo Eco System — VPN Blacklist — Зеркало BEDOLAGA-DEV/VPN-BLACKLIST',
    `# Источник: https://github.com/BEDOLAGA-DEV/VPN-BLACKLIST/blob/main/blacklist.txt`,
    `# Записей: ${sortedIds.length} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # <причина бана>',
    ...sortedIds.map((id) => {
      const reason = entriesMap.get(id);
      return reason ? `${id} # ${reason}` : `${id} # Бан из BEDOLAGA-DEV/VPN-BLACKLIST`;
    }),
    '',
  ];
  fs.writeFileSync(BEDOLAGA_TXT_PATH, txtLines.join('\n'), 'utf8');

  // 2. Clean flat JSON map: { "<telegram_id>": "<причина бана>" }
  const flatJson = {};
  for (const id of sortedIds) {
    flatJson[id] = entriesMap.get(id) || 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST';
  }
  fs.writeFileSync(BEDOLAGA_JSON_PATH, JSON.stringify(flatJson, null, 2) + '\n', 'utf8');

  console.log(`Synced BEDOLAGA-DEV/VPN-BLACKLIST: ${sortedIds.length} entries with reasons preserved.`);
}

run().catch((err) => {
  console.error('Upstream sync failed:', err.message);
  process.exit(1);
});
