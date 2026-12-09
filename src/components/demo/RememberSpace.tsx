"use client";

import { useEffect } from "react";

/** Guarda la liga del espacio en este navegador: así "Medir una marca" la suma al mismo espacio. */
export default function RememberSpace({ token }: { token: string }) {
  useEffect(() => {
    try {
      localStorage.setItem("n3-geotool-space", JSON.stringify(token));
      // Quien tiene la liga ya se registró: no le volvemos a pedir el registro del GeoTool.
      if (!localStorage.getItem("n3-geotool-access")) localStorage.setItem("n3-geotool-access", JSON.stringify({ space: true }));
    } catch {
      /* sin almacenamiento */
    }
  }, [token]);
  return null;
}
