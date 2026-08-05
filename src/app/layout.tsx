import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "micro-crm",
  description: "Agendamento via WhatsApp para profissionais de beleza",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
