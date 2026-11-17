// Limitation de débit en mémoire (par instance serverless — protection de base contre les abus).
const seaux = new Map<string, number[]>();

export function limiter(cle: string, max: number, fenetreMs: number): { ok: boolean; reessayerDans: number } {
  const now = Date.now();
  const recents = (seaux.get(cle) ?? []).filter((t) => now - t < fenetreMs);
  if (recents.length >= max) {
    seaux.set(cle, recents);
    return { ok: false, reessayerDans: Math.ceil((fenetreMs - (now - recents[0])) / 1000) };
  }
  recents.push(now);
  seaux.set(cle, recents);
  if (seaux.size > 2000) for (const [k, v] of seaux) if (!v.some((t) => now - t < fenetreMs)) seaux.delete(k);
  return { ok: true, reessayerDans: 0 };
}

export const ipDe = (req: Request) => (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
