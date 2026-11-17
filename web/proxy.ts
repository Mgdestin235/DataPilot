import { NextRequest, NextResponse } from "next/server";

// Contrôle d'accès : si APP_PASSWORD est défini, toute la plateforme (pages + API) exige une authentification Basic.
export function proxy(req: NextRequest) {
  const mdp = process.env.APP_PASSWORD;
  if (!mdp) return NextResponse.next();
  const h = req.headers.get("authorization");
  if (h?.startsWith("Basic ")) {
    try {
      const dec = atob(h.slice(6));
      const p = dec.slice(dec.indexOf(":") + 1);
      let diff = p.length ^ mdp.length;
      for (let i = 0; i < Math.max(p.length, mdp.length); i++) diff |= (p.charCodeAt(i) || 0) ^ (mdp.charCodeAt(i) || 0);
      if (diff === 0) return NextResponse.next();
    } catch {}
  }
  return new NextResponse("Authentification requise", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="DataPilot IA", charset="UTF-8"' } });
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
