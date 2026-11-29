import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "台灣租屋透明地圖",
  description: "找租屋行情、看市場資訊，讓每一次租屋決定都有更多依據。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-Hant" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        {children}
      </body>
    </html>
  );
}
