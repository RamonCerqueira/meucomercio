import "@fontsource-variable/dm-sans";
import "@fontsource-variable/fraunces";
import "./style.css";
export const metadata = { title: "Meu Comércio • Balcão" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
