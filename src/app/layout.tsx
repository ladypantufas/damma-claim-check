import type { Metadata } from "next";
import { Archivo, Geist_Mono, Jost } from "next/font/google";
import "./globals.css";

// DAMMA typography (identity board, 28/11/2026): Jost for titles, Archivo for text.
const jost = Jost({
  variable: "--font-jost",
  subsets: ["latin"],
});

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "DAMMA Claim Check",
  description: "Verified crypto news for Solana tokens. Claims checked against CoinGecko data, reports anchored on Solana.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${jost.variable} ${archivo.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
