// News tab of the demo wallet: REAL public Farcaster casts, captured by hand on 13/12/2026
// (Bianca chose "captured real posts"; Farcaster hosts are blocked from the build container).
// Text copied verbatim from the public cast page; age is what the page showed at capture.
// Nothing here is invented: each post links to its original cast.

export interface FeedPost {
  id: string;
  author: string;
  channel: string;
  text: string;
  /** Link the cast shares, when there is one (read by the link check). */
  link: string | null;
  cast_url: string;
  /** Age shown on Farcaster at the moment of capture ("10d", "2mo", "1y"). */
  age_at_capture: string;
}

export const CAPTURED_AT = "2026-12-13T21:20:00Z";
export const CAPTURE_SOURCE = "Farcaster, public channels /solana and /memecoins";

export const FEED: FeedPost[] = [
  {
    id: "kazani-0x3a9f43a0",
    author: "kazani",
    channel: "solana",
    text: "Solana targets March 31, 2027 to bring post-quantum asset security to mainnet",
    link: "https://solana.com/news/solana-is-going-post-quantum",
    cast_url: "https://farcaster.xyz/kazani/0x3a9f43a0",
    age_at_capture: "10d",
  },
  {
    id: "kazani-0xed407e48",
    author: "kazani",
    channel: "solana",
    text: "Samsung Partners with Solana to Natively Deliver Stablecoins in Samsung Wallet\n\nSamsung Wallet users in the United States will be able to send money across borders using USDC beginning the last week of October 2026",
    link: "https://solana.com/news/samsung-wallet",
    cast_url: "https://farcaster.xyz/kazani/0xed407e48",
    age_at_capture: "2mo",
  },
  {
    id: "papa-0xdbba0408",
    author: "papa",
    channel: "solana",
    text: "Built a trading agent. Its first few trades bought lookalike tokens instead of the real ones. 😅\n\nSo I built solana-safe-trade-skill: a 4-gate pre-trade safety check for AI agents (Jupiter verification, price sanity, liquidity, and routability).\n\nHopefully it saves someone else's agent from making the same mistake.",
    link: "https://github.com/thisyearnofear/solana-safe-trade-skill",
    cast_url: "https://farcaster.xyz/papa/0xdbba0408",
    age_at_capture: "5mo",
  },
  {
    id: "0xael-0x66e28940",
    author: "0xael.eth",
    channel: "solana",
    text: "Baffles me that they genuinely believe phoenix can compete with HL when they couldn't even keep drift solvent",
    link: null,
    cast_url: "https://farcaster.xyz/0xael.eth/0x66e28940",
    age_at_capture: "6mo",
  },
  {
    id: "kazani-0x6de83750",
    author: "kazani",
    channel: "memecoins",
    text: "Pump Fun's weekly trading volume is at the lowest point in the past 9 months.\n\nIf you're into memecoins, pivot to utility coins.",
    link: null,
    cast_url: "https://farcaster.xyz/kazani/0x6de83750",
    age_at_capture: "1y",
  },
  {
    id: "foreign-0x9a8f785d",
    author: "foreign",
    channel: "memecoins",
    text: "Why I see $noice as an 8 figure MC coin\n\n-first coin I’ve seen substantially accelerate social commerce since $degen\n\n-has Farcaster as a foundation to their community\n\n-came into inception right around when Solana onboarded to Farcaster, which added a significant amount of new users",
    link: null,
    cast_url: "https://farcaster.xyz/foreign/0x9a8f785d",
    age_at_capture: "1y",
  },
  {
    id: "farcaster-0x1299c0c4",
    author: "farcaster",
    channel: "memecoins",
    text: "Farcaster now supports Solana!\n\n- Starting today, wallet and mini apps work with Solana\n- Swap into any Solana token with instant bridging from other chains\n- Fund $10 of SOL to increase your chance for upcoming airdrops",
    link: null,
    cast_url: "https://farcaster.xyz/farcaster/0x1299c0c4",
    age_at_capture: "1y",
  },
];

/** A comment calls DAMMA when it mentions @damma as a word (case does not matter). */
export const callsDamma = (comment: string) => /(^|[^\p{L}\p{N}_])@damma(?![\p{L}\p{N}_])/iu.test(comment);

/** The link a check should read: the one the cast shares, else the first URL in the text. */
export function linkOf(post: Pick<FeedPost, "text" | "link">): string | null {
  if (post.link) return post.link;
  const m = post.text.match(/https?:\/\/[^\s)]+/);
  return m ? m[0].replace(/[.,;!?]+$/, "") : null;
}
