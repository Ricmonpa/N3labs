import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/panel", "/informe/", "/avante", "/autycom", "/leviton-legibilidad", "/scan-geo", "/geotool"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
