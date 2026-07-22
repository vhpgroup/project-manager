import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Quản lý gói thầu",
    template: "%s | Quản lý gói thầu",
  },
  description:
    "Phần mềm nội bộ quản lý vòng đời gói thầu đã trúng: hợp đồng, mua hàng, giao nhận, nghiệm thu, hóa đơn, công nợ và lợi nhuận",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f6cbd",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi">
      <body className="antialiased">{children}</body>
    </html>
  );
}
