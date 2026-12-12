import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { connectGoogle, GOOGLE_COOKIE, readState } from "@/lib/panel/google";
import { LinkError } from "@/lib/panel/links";
import { ownStudy } from "@/lib/panel/space";

export const maxDuration = 60;

/** Regreso de Google después de que el cliente dio (o negó) el permiso. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const jar = await cookies();
  const state = readState(url.searchParams.get("state"), jar.get(GOOGLE_COOKIE)?.value);
  jar.delete({ name: GOOGLE_COOKIE, path: "/api/geo/google" });
  if (!state || !(await ownStudy(state.token, state.studyId).catch(() => false))) {
    return NextResponse.redirect(new URL("/scan-geo?modo=llave", url.origin));
  }

  const back = (result: string) => NextResponse.redirect(new URL(`/geotool/${state.token}/${state.studyId}?google=${result}`, url.origin));
  const code = url.searchParams.get("code");
  if (!code) return back("no");
  try {
    await connectGoogle(state.studyId, code, url.origin);
    return back("ok");
  } catch (err) {
    console.error("google connect failed", err instanceof LinkError ? `${err.code} ${err.detail ?? ""}` : err);
    return back("error");
  }
}
