// Cache for claim extraction, so the same text is never sent to the
// language model twice. Two layers: memory (fast) and JSON files on disk
// (survive a restart, useful for the News batch). Only successful results
// are cached. The key changes when the model or the prompt changes.

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const MAX_MEMORY_ENTRIES = 500;
const memory = new Map<string, unknown>();

/** Same text with different spacing gives the same key. Case and digits are kept. */
export function normalizeText(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

/**
 * The cache keeps results AFTER our validation rules ran on the model's answer. When those rules
 * change, old entries would keep the old behavior (found 13/12/2026: a fix to the qualifier did not
 * reach cached texts). Change this value whenever validation or post-processing rules change.
 */
export const RULES_VERSION = "2026-12-13-p2";

export function cacheKey(parts: { model: string; promptVersion: string; text: string }): string {
  return createHash("sha256")
    .update(JSON.stringify([parts.model, parts.promptVersion, RULES_VERSION, normalizeText(parts.text)]))
    .digest("hex");
}

/** Folder for the disk layer. Empty value turns the disk layer off. */
function cacheDir(): string | null {
  const dir = process.env.EXTRACTION_CACHE_DIR ?? ".cache/extractions";
  return dir.trim() ? dir : null;
}

export async function cacheGet<T>(key: string): Promise<T | undefined> {
  if (memory.has(key)) return memory.get(key) as T;
  const dir = cacheDir();
  if (!dir) return undefined;
  try {
    const value = JSON.parse(await readFile(path.join(dir, `${key}.json`), "utf8")) as T;
    remember(key, value);
    return value;
  } catch {
    return undefined; // missing or unreadable file = cache miss
  }
}

export async function cacheSet(key: string, value: unknown): Promise<void> {
  remember(key, value);
  const dir = cacheDir();
  if (!dir) return;
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${key}.json`), JSON.stringify(value));
  } catch {
    // Read-only disk (for example on serverless hosting): memory layer still works.
  }
}

function remember(key: string, value: unknown) {
  if (memory.size >= MAX_MEMORY_ENTRIES) memory.delete(memory.keys().next().value as string);
  memory.set(key, value);
}

/** For tests. */
export function clearMemoryCache() {
  memory.clear();
}

/** Empties the memory layer (measurement scripts only). */
export function cacheClear(): void {
  memory.clear();
}
