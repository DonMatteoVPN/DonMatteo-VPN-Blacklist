#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Upstream BEDOLAGA-DEV/VPN-BLACKLIST Sync & Diff Checker
 *  Pulls latest blacklist.txt, validates Telegram IDs, tracks added/removed IDs
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const CONFIG_PATH = path.join(ROOT, 'data', 'config.json');
const FEEDS_DIR = path.join(ROOT, 'feeds');
const BEDOLAGA_PATH = path.join(FEEDS_DIR, 'bedolaga-upstream.json');

fs.mkdirSync(FEEDS_DIR, { recursive: true });

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
}

const config = readJson(CONFIG_PATH, {});
const upstreamUrl = config.upstreamBlacklistUrl || 'https://raw.githubusercontent.com/BEDOLAGA-DEV/VPN-BLACKLIST/main/blacklist.txt';
const prevSnapshot = readJson(BEDOLAGA_PATH, { ids: [] });
const prevSet = new Set((prevSnapshot.ids || []).map(String));

async function run() {
  console.log(`Checking updates from BEDOLAGA-DEV/VPN-BLACKLIST: ${upstreamUrl}`);
  const res = await fetch(upstreamUrl, {
    headers: { 'User-Agent': 'DonMatteo-VPN-Blacklist-Sync/1.0' },
  });

  if (!res.ok) {
    throw new Error(`Upstream HTTP ${res.status}`);
  }

  const rawText = await res.text();
  const idSet = new Set();

  for (const rawLine of rawText.split(/\r?\n/)) {
    const clean = rawLine.split('#')[0].trim();
    if (/^\d{5,15}$/.test(clean)) {
      idSet.add(clean);
    }
  }

  const ids = Array.from(idSet).sort((a, b) => Number(a) - Number(b));
  const added = ids.filter((id) => !prevSet.has(id));
  const removed = Array.from(prevSet).filter((id) => !idSet.has(id));

  const snapshot = {
    source: 'BEDOLAGA-DEV/VPN-BLACKLIST',
    sourceUrl: upstreamUrl,
    syncedAt: new Date().toISOString(),
    count: ids.length,
    addedSinceLastSync: added,
    removedSinceLastSync: removed,
    ids,
  };

  fs.writeFileSync(BEDOLAGA_PATH, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  console.log(`Synced BEDOLAGA-DEV/VPN-BLACKLIST: ${ids.length} IDs (+${added.length} / -${removed.length}).`);
}

run().catch((err) => {
  console.error('Upstream sync failed:', err.message);
  process.exit(1);
});
