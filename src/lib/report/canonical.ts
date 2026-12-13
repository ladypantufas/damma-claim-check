// Canonical JSON (keys sorted, no spaces) and its SHA-256, so anyone can
// recompute the report hash. Numbers and strings use JSON.stringify, which
// follows the same rules as RFC 8785 for the values a report contains.

import { createHash } from "node:crypto";

export { canonicalJson } from "./canonical-json";

export const sha256Hex = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
