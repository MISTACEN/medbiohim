export const metadata = {
  title: "MEDBIOHIM GigaChat relay",
  description: "Внутренний прокси GigaChat для резервного контура Layero",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
