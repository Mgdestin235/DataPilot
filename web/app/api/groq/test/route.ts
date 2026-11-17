import { NextRequest, NextResponse } from "next/server";
import { LlmError, completer, config, erreurJson } from "@/lib/server/llm";
import { ipDe, limiter } from "@/lib/server/ratelimit";

export const maxDuration = 60;

/** Test réel : configuration → appel API → vérification du résultat → latence. */
export async function POST(req: NextRequest) {
  const rl = limiter(`test:${ipDe(req)}`, 10, 5 * 60_000);
  if (!rl.ok) return NextResponse.json({ ok: false, statut: "quota", message: `Trop de tests, réessayez dans ${rl.reessayerDans} s.` }, { status: 429 });

  const cfg = config();
  const etapes: { etape: string; ok: boolean; detail?: string }[] = [];
  if (!cfg.groqConfigure) {
    etapes.push({ etape: "Configuration du fournisseur", ok: false, detail: "GROQ_API_KEY absente de l'environnement serveur" });
    return NextResponse.json({ ok: false, statut: "not_configured", message: "Groq n'est pas configuré sur le serveur.", diagnostic: "Ajoutez GROQ_API_KEY dans les variables d'environnement puis redéployez. La clé ne doit jamais être saisie dans le navigateur.", etapes, date: new Date().toISOString() });
  }
  etapes.push({ etape: "Configuration du fournisseur", ok: true, detail: "GROQ_API_KEY présente (valeur jamais exposée)" });

  let modele: string | undefined;
  try { modele = ((await req.json()) as { modele?: string }).modele; } catch {}

  const jeton = Math.random().toString(36).slice(2, 8).toUpperCase();
  try {
    const r = await completer(
      [{ role: "user", content: `Réponds uniquement par le mot : OK-${jeton}` }],
      { modele, maxTokens: 20, temperature: 0, timeoutMs: 30_000 },
    );
    etapes.push({ etape: "Appel API réel", ok: true, detail: `${r.latenceMs} ms` });
    const valide = r.texte.includes(`OK-${jeton}`);
    etapes.push({ etape: "Vérification du résultat", ok: valide, detail: valide ? "Jeton de contrôle retrouvé dans la réponse" : `Réponse inattendue : « ${r.texte.slice(0, 60)} »` });
    console.log(`[datapilot] test groq ok model=${r.modele} latence=${r.latenceMs}ms tokens=${r.usage.total ?? "?"}`);
    return NextResponse.json({
      ok: valide, statut: valide ? "connected" : "error", message: valide ? "Connexion confirmée par un appel réel." : "L'API répond mais le résultat n'est pas conforme.",
      modele: r.modele, fournisseur: r.fournisseur, latenceMs: r.latenceMs, usage: r.usage, etapes, date: new Date().toISOString(),
    });
  } catch (e) {
    const { corps } = erreurJson(e);
    etapes.push({ etape: "Appel API réel", ok: false, detail: corps.erreur });
    return NextResponse.json({ ok: false, statut: e instanceof LlmError ? e.code : "error", message: corps.erreur, diagnostic: corps.diagnostic, etapes, date: new Date().toISOString() });
  }
}
