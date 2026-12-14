// Social networks that only show a post to signed-in visitors or build it with JavaScript:
// DAMMA cannot read them by link, so the person pastes the post text (Instagram case, 14/12/2026).

const SOCIAL: Record<string, string> = {
  "instagram.com": "Instagram",
  "facebook.com": "Facebook",
  "fb.com": "Facebook",
  "threads.net": "Threads",
  "threads.com": "Threads",
  "tiktok.com": "TikTok",
  "x.com": "X",
  "twitter.com": "X",
  "linkedin.com": "LinkedIn",
};

/** Network name when the link is a social network post DAMMA cannot open, else null. */
export function socialNetworkOf(raw: string): string | null {
  let host: string;
  try {
    host = new URL(raw).hostname.toLowerCase();
  } catch {
    return null;
  }
  for (const [domain, name] of Object.entries(SOCIAL)) {
    if (host === domain || host.endsWith(`.${domain}`)) return name;
  }
  return null;
}

export function socialNetworkMessage(name: string): string {
  return `${name} posts cannot be read by link: the site only shows them to signed-in visitors. Copy the content text into the text box and click Find claims. The link stays in the report as the source.`;
}
