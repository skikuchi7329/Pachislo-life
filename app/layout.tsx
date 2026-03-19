import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pachislo Life: The Edge of EV",
  description:
    "期待値は正義、だが運には勝てない。パチスロ専業ローグライクゲーム。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body className="bg-dark-900 text-white antialiased crt-overlay">
        {children}
      </body>
    </html>
  );
}
