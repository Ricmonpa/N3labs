"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, X, Sparkles, Radar, ChevronDown } from "lucide-react";
import Image from "next/image";
import { useLanguage } from "@/context/LanguageContext";
import { ENGEL_CALENDLY } from "./Calendly";

function LangToggle({ className = "" }: { className?: string }) {
  const { lang, setLang } = useLanguage();
  return (
    <div className={`inline-flex items-center rounded-lg border border-white/10 overflow-hidden text-xs font-semibold ${className}`}>
      {(["es", "en"] as const).map((l) => (
        <button
          key={l}
          onClick={() => setLang(l)}
          className={`px-2.5 py-1.5 uppercase transition-colors ${
            lang === l ? "bg-red-600 text-white" : "text-slate-400 hover:text-white"
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

// Un link del menu puede apuntar a otro sitio: si trae protocolo, se usa tal cual
// y se abre en pestana nueva; si no, es una ruta interna.
function navLinkProps(href: string) {
  const external = /^https?:\/\//.test(href);
  return external
    ? { href, target: "_blank", rel: "noopener noreferrer" as const }
    : { href: `/${href}` };
}

export default function Nav() {
  const { t, lang } = useLanguage();
  // Menú GEO: servicios (con los tests dentro), glosario y artículos.
  const geoLinks = [
    { href: "/servicios-geo", label: lang === "en" ? "GEO services" : "Servicios GEO", hint: lang === "en" ? "Diagnosis, rankings, CDN, G3olink and Neurowriting" : "Diagnóstico, rankings, CDN, G3olink y Neuroescritura" },
    { href: "/glosario", label: lang === "en" ? "Glossary" : "Glosario", hint: lang === "en" ? "GEO, AEO, fan-outs, tokens and more" : "GEO, AEO, fan-outs, tokens y más" },
    { href: "/articulos-geo", label: lang === "en" ? "Articles of interest" : "Artículos de interés", hint: lang === "en" ? "Reading by Engel Fonseca" : "Lecturas de Engel Fonseca" },
    { href: "/demo-geo", label: "N3 GeoTool", hint: lang === "en" ? "Full tool · sign-up" : "Herramienta completa · con registro" },
    { href: lang === "en" ? "/geotest-en.html" : "/geotest.html", label: "GEO Fast Test", hint: lang === "en" ? "Quick free test" : "Prueba rápida gratis" },
  ];
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [geoOpen, setGeoOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`animate-header-in fixed top-0 inset-x-0 z-50 transition-all duration-500 ${
        scrolled
          ? "glass border-b border-white/5 py-3"
          : "bg-transparent py-5"
      }`}
    >
      <div className="max-w-7xl mx-auto px-6 flex items-center justify-between">
        <a href="/" className="shrink-0">
          <Image src="/n3-logo.png" alt="N3 Thinktech IA Laboratory" width={160} height={63} priority className="w-[104px] xl:w-[160px] h-auto" />
        </a>

        {/* Desktop links */}
        <nav className="hidden lg:flex items-center gap-2.5 xl:gap-5">
          {t.nav.links.map((l) => (
            <a
              key={l.href}
              {...navLinkProps(l.href)}
              className="text-[13px] xl:text-sm text-slate-400 hover:text-white transition-colors duration-200 font-medium whitespace-nowrap"
            >
              {l.label}
            </a>
          ))}
          <a
            href="/prompter"
            className="text-[13px] xl:text-sm font-semibold text-red-400 hover:text-red-300 transition-colors duration-200 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Sparkles size={13} className="hidden xl:block" />
            {t.prompter.navLabel}
          </a>
          <div className="relative group" onMouseLeave={() => setGeoOpen(false)}>
            <button
              type="button"
              onClick={() => setGeoOpen((v) => !v)}
              aria-expanded={geoOpen}
              aria-haspopup="true"
              className="text-[13px] xl:text-sm font-semibold text-red-400 hover:text-red-300 transition-colors duration-200 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Radar size={13} className="hidden xl:block" />
              GEO
              <ChevronDown size={13} className="transition-transform group-hover:rotate-180" />
            </button>
            <div
              className={`absolute left-1/2 -translate-x-1/2 top-full pt-3 w-64 ${geoOpen ? "block" : "hidden"} group-hover:block group-focus-within:block`}
            >
              <div className="glass rounded-xl border border-white/10 p-1.5 shadow-xl shadow-black/40">
                {geoLinks.map((g) => (
                  <a key={g.href} href={g.href} className="block rounded-lg px-3 py-2.5 hover:bg-white/[0.06]">
                    <span className="block text-sm font-semibold text-white">{g.label}</span>
                    <span className="block text-xs text-zinc-400">{g.hint}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </nav>

        {/* CTA + lang */}
        <div className="hidden lg:flex items-center gap-2.5 xl:gap-4">
          <LangToggle />
          <a
            href={ENGEL_CALENDLY}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-semibold px-3 xl:px-5 py-2.5 rounded-lg whitespace-nowrap bg-gradient-to-r from-red-600 to-red-500 text-white hover:from-red-500 hover:to-red-400 transition-all duration-200 shadow-lg shadow-red-900/30"
          >
            {t.nav.cta}
          </a>
        </div>

        {/* Mobile toggle */}
        <div className="lg:hidden flex items-center gap-3">
          <LangToggle />
          <button
            className="text-slate-400 hover:text-white"
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="lg:hidden glass border-t border-white/5"
          >
            <div className="px-6 py-6 flex flex-col gap-5">
              {t.nav.links.map((l) => (
                <a
                  key={l.href}
                  {...navLinkProps(l.href)}
                  onClick={() => setOpen(false)}
                  className="text-slate-300 font-medium text-base"
                >
                  {l.label}
                </a>
              ))}
              <a
                href="/prompter"
                onClick={() => setOpen(false)}
                className="text-red-400 font-semibold text-base flex items-center gap-1.5"
              >
                <Sparkles size={14} />
                {t.prompter.navLabel}
              </a>
              <div>
                <p className="text-red-400 font-semibold text-base flex items-center gap-1.5">
                  <Radar size={14} />
                  GEO
                </p>
                <div className="mt-3 ml-5 flex flex-col gap-3 border-l border-white/10 pl-4">
                  {geoLinks.map((g) => (
                    <a key={g.href} href={g.href} onClick={() => setOpen(false)}>
                      <span className="block text-slate-200 font-medium text-base">{g.label}</span>
                      <span className="block text-xs text-zinc-500">{g.hint}</span>
                    </a>
                  ))}
                </div>
              </div>
              <a
                href={ENGEL_CALENDLY}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
                className="mt-2 text-sm font-semibold px-5 py-3 rounded-lg bg-gradient-to-r from-red-600 to-red-500 text-white text-center"
              >
                {t.nav.cta}
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
