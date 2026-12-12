// Report storage. Disk for now (.cache/reports); hosting will use Blob storage
// (architecture doc). Report ids are UUIDs, checked before touching the disk.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { StoredReport } from "./build";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const dir = () => process.env.REPORT_DIR?.trim() || ".cache/reports";
export const isReportId = (id: string) => UUID.test(id);

export async function saveReport(r: StoredReport): Promise<void> {
  await mkdir(dir(), { recursive: true });
  await writeFile(path.join(dir(), `${r.report.report_id}.json`), JSON.stringify(r, null, 2));
}

export async function loadReport(id: string): Promise<StoredReport | null> {
  if (!isReportId(id)) return null;
  try {
    return JSON.parse(await readFile(path.join(dir(), `${id}.json`), "utf8")) as StoredReport;
  } catch {
    return null;
  }
}
