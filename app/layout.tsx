import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { Providers } from "./components/providers";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"], display: "swap" });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const pixelSquare = localFont({ src: "./fonts/GeistPixel-Square.woff2", variable: "--font-pixel-square", display: "swap" });
const pixelCircle = localFont({ src: "./fonts/GeistPixel-Circle.woff2", variable: "--font-pixel-circle", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL("https://isobar-five.vercel.app"),
  title: "isobar — markets that settle on the real world",
  description: "Prediction markets resolved by a quorum of staked sensor stations and people, on Solana.",
  icons: { icon: "/icon.svg", shortcut: "/icon.svg", apple: "/icon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`dark ${geist.variable} ${geistMono.variable} ${pixelSquare.variable} ${pixelCircle.variable}`}
      suppressHydrationWarning
    >
      <body className="bg-background font-sans text-foreground antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
