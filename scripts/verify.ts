// Checks a DAMMA report against its registration on Solana devnet, from a terminal.
//   npm run verify -- <report> <signature> [issuer address]
// <report>: a saved JSON file (the output of /api/report/{id}, or just its "report" object)
//           or the URL of /api/report/{id}.
// <signature>: the transaction signature shown on the report page (Solana Explorer link).
// Reads the transaction from Solana's public devnet RPC (or SOLANA_RPC_URL), never from DAMMA.
// Exit code 0 when every check passes, 1 when one fails, 2 on bad input.

import { readFile } from "node:fs/promises";
import { devnet, isSignature, verifyReport } from "../src/lib/solana/verify";

async function loadReport(arg: string): Promise<unknown> {
  const raw = /^https?:\/\//.test(arg) ? await (await fetch(arg)).text() : await readFile(arg, "utf8");
  const json = JSON.parse(raw) as { report?: unknown };
  return json && typeof json === "object" && "report" in json ? json.report : json; // accepts both shapes
}

async function main() {
  const [reportArg, signature, issuer] = process.argv.slice(2);
  if (!reportArg || !signature || !isSignature(signature)) {
    console.error("Usage: npm run verify -- <report.json | https://.../api/report/{id}> <signature> [issuer address]");
    process.exit(2);
  }

  const report = await loadReport(reportArg);
  const v = await verifyReport(report, signature, issuer, devnet(process.env.SOLANA_RPC_URL?.trim() || undefined));
  for (const c of v.checks) console.log(`${c.ok ? "OK  " : "FAIL"} ${c.label}\n     ${c.detail}`);
  if (!issuer) console.log("     (issuer not checked: pass the DAMMA issuer address as the third argument)");
  console.log(v.ok ? "\nVERIFIED: this report is the one registered on Solana devnet." : "\nNOT VERIFIED.");
  process.exit(v.ok ? 0 : 1);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(2);
});
