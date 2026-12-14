// The demo wallet became DAMMA News (14/12/2026, Bianca): the News tab lives inside DAMMA, and
// a partner wallet is the one that would integrate it. Old links land on the new tab.

import { redirect } from "next/navigation";

export default function WalletPage() {
  redirect("/news");
}
