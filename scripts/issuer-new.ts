// Creates the DAMMA issuer key for Solana devnet, on your own computer.
//   npm run issuer:new
// The secret goes straight into .env.local (ignored by git) and is never printed.
// Only the public address is shown: fund it at https://faucet.solana.com (devnet).
// For the deploy, copy the DAMMA_ISSUER_SECRET_KEY line from .env.local into the
// hosting settings. Refuses to overwrite a key that already exists.

import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const FILE = ".env.local";
const current = existsSync(FILE) ? readFileSync(FILE, "utf8") : "";
if (/^DAMMA_ISSUER_SECRET_KEY=\S+/m.test(current)) {
  const secret = current.match(/^DAMMA_ISSUER_SECRET_KEY=(\S+)/m)![1];
  console.log(`A key already exists in ${FILE}. Its public address: ${Keypair.fromSecretKey(bs58.decode(secret)).publicKey.toBase58()}`);
  process.exit(0);
}
const k = Keypair.generate();
appendFileSync(FILE, `${current && !current.endsWith("\n") ? "\n" : ""}DAMMA_ISSUER_SECRET_KEY=${bs58.encode(k.secretKey)}\n`);
console.log(`Saved the DAMMA issuer key in ${FILE} (secret not shown).`);
console.log(`Public address: ${k.publicKey.toBase58()}`);
console.log("Next: put devnet SOL in it at https://faucet.solana.com (choose devnet).");
