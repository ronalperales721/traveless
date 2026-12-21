import type { Metadata, Viewport } from "next";
import "./globals.css";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Traveless | Cuaderno Titicaca",
  description:
    "Plataforma web de reservas de transporte lacustre, transparencia tarifaria y embarque offline en el lago Titicaca.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#172f56",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body>
        <a className="skip-link" href="#contenido">
          Saltar al contenido
        </a>
        <header className="site-header">
          <Link className="brand" href="/" aria-label="Traveless, inicio">
            traveless<span aria-hidden="true">.</span>
          </Link>
          <nav aria-label="Navegación principal">
            <Link href="/">Inicio</Link>
            <Link href="/viajes">Salidas</Link>
            <Link href="/cuenta">Mi cuenta</Link>
          </nav>
        </header>
        {children}
        <footer className="site-footer">
          <span>Traveless · Lago Titicaca, Perú · Cuaderno Titicaca</span>
          <span>Transporte lacustre verificado · Puno</span>
        </footer>
      </body>
    </html>
  );
}
