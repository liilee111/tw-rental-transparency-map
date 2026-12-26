import type { Metadata } from "next";
import { SiteHeader } from "./components/site-header";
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
    // 瀏覽器擴充功能常在 React 載入前替 <html>、<body> 加上屬性，造成 hydration 警告。
    // suppressHydrationWarning 只忽略這兩個元素本身的屬性差異，內部元件的錯誤仍會顯示。
    <html lang="zh-Hant" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <SiteHeader />
        {children}
      </body>
    </html>
  );
}
