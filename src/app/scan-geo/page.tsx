import { cookies } from "next/headers";
import type { Metadata } from "next";
import { LanguageProvider } from "@/context/LanguageContext";
import type { Lang } from "@/lib/translations";
import Nav from "@/components/Nav";
import GeoAudit from "@/components/GeoAudit";
import GeoToolGate from "@/components/demo/GeoToolGate";
import Footer from "@/components/Footer";

const TITLE = "Scan GEO completo · N3";
const DESCRIPTION =
  "Medimos si ChatGPT, Gemini, Claude y Perplexity recomiendan tu marca frente a tu competencia, con la evidencia de cada respuesta.";

const META: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/scan-geo" },
  robots: { index: false, follow: false },
  openGraph: { type: "website", siteName: "N3 Thinktech · IA Laboratory", locale: "es_MX", url: "/scan-geo", title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

/** En /geotool (que llega aquí con modo=llave) la pestaña dice el nombre de la herramienta. */
export async function generateMetadata({ searchParams }: PageProps<"/scan-geo">): Promise<Metadata> {
  if ((await searchParams).modo !== "llave") return META;
  const title = "N3 GeoTool";
  return { ...META, title, alternates: { canonical: "/geotool" }, openGraph: { ...META.openGraph, url: "/geotool", title }, twitter: { ...META.twitter, title } };
}

export const dynamic = "force-dynamic";

function resolve(value: string | undefined): Lang | null {
  return value === "en" || value === "es" ? value : null;
}

export default async function ScanGeoPage({ searchParams }: PageProps<"/scan-geo">) {
  const sp = await searchParams;
  const cookieStore = await cookies();

  // El N3 GeoTool está en español: su medición sigue en español aunque el navegador tenga guardado otro idioma.
  const fromGeoTool = sp.modo === "llave";
  const initialLang: Lang =
    resolve(typeof sp.lang === "string" ? sp.lang : undefined) ??
    (fromGeoTool ? "es" : null) ??
    resolve(cookieStore.get("n3-lang")?.value) ??
    resolve(cookieStore.get("n3-geo")?.value) ??
    "es";

  return (
    <LanguageProvider initialLang={initialLang}>
      <main className="min-h-screen bg-[#06060c]">
        <Nav />
        {/* Medir es parte del N3 GeoTool: pide registro, y la llave de API la pone el visitante. */}
        <GeoToolGate frame="px-4 sm:px-6 pt-28 pb-16">
          <GeoAudit keyRequired initialUrl={typeof sp.sitio === "string" ? sp.sitio.slice(0, 300) : ""} />
        </GeoToolGate>
        <Footer />
      </main>
    </LanguageProvider>
  );
}
