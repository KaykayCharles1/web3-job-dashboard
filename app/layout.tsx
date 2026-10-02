import type { Metadata } from "next";
import { IBM_Plex_Mono, Manrope } from "next/font/google";
import "../styles/globals.css";

const sans = Manrope({ subsets: ["latin"], variable: "--font-sans" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "Deploy Radar | Web3 lead generation",
  description: "Newly verified contracts across chains, filtered for projects with no website.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className={`${sans.variable} ${mono.variable} min-h-screen bg-zinc-950 font-[family-name:var(--font-sans)] text-zinc-100 antialiased`}>
        {children}
      </body>
    </html>
  );
}
