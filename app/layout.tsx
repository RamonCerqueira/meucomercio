import "@fontsource-variable/plus-jakarta-sans";
import "./style.css";
export const metadata = { title: "Meu Comércio" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
