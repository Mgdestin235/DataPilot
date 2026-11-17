// Fournisseur LLM côté serveur uniquement. Les clés ne quittent jamais ce module.
import Anthropic from "@anthropic-ai/sdk";

export type ChatMsg = { role: "system" | "user" | "assistant"; content: string };
export type Usage = { prompt: number | null; completion: number | null; total: number | null };
export type Completion = { texte: string; modele: string; usage: Usage; latenceMs: number; fournisseur: string };

export type LlmErrorCode = "not_configured" | "auth" | "quota" | "timeout" | "unavailable" | "bad_request" | "aborted" | "error";
export class LlmError extends Error {
  constructor(public code: LlmErrorCode, message: string, public httpStatus = 502, public diagnostic?: string) {
    super(message);
  }
}

const GROQ_URL = "https://api.groq.com/openai/v1";
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
const NON_CHAT = /whisper|tts|guard|playai|embed|orpheus|distil-whisper/i;

export function config() {
  const groqKey = process.env.GROQ_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  const wanted = process.env.LLM_PROVIDER;
  const fournisseur: "groq" | "anthropic" | null =
    wanted === "anthropic" && anthropicKey ? "anthropic" : groqKey ? "groq" : anthropicKey ? "anthropic" : null;
  return {
    fournisseur,
    groqConfigure: !!groqKey,
    anthropicConfigure: !!anthropicKey,
    modeleParDefaut: fournisseur === "anthropic" ? process.env.ANTHROPIC_MODEL || "claude-opus-4-8" : process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL,
    authActive: !!process.env.APP_PASSWORD,
  };
}

function mapHttp(status: number, body: string): LlmError {
  const detail = body.slice(0, 300).replace(/gsk_[A-Za-z0-9]+/g, "gsk_***");
  if (status === 401 || status === 403) return new LlmError("auth", "Clé API refusée par le fournisseur (401/403).", 502, "Vérifiez la valeur de GROQ_API_KEY dans les variables d'environnement du serveur.");
  if (status === 429) return new LlmError("quota", "Quota ou limite de débit atteint (429).", 429, "Attendez quelques instants ou changez de modèle. " + detail);
  if (status === 400 || status === 404) return new LlmError("bad_request", "Requête refusée (modèle indisponible ou paramètre invalide).", 400, detail);
  if (status >= 500) return new LlmError("unavailable", `Service du fournisseur indisponible (${status}).`, 503, detail);
  return new LlmError("error", `Erreur du fournisseur (${status}).`, 502, detail);
}

let cacheModeles: { t: number; liste: { id: string; contexte: number | null; proprietaire: string }[] } | null = null;
export async function modelesGroq(force = false) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new LlmError("not_configured", "GROQ_API_KEY n'est pas définie sur le serveur.", 503, "Ajoutez GROQ_API_KEY dans les variables d'environnement (Vercel → Settings → Environment Variables) puis redéployez.");
  if (!force && cacheModeles && Date.now() - cacheModeles.t < 5 * 60_000) return cacheModeles.liste;
  let res: Response;
  try {
    res = await fetch(`${GROQ_URL}/models`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
  } catch (e) {
    throw new LlmError(e instanceof Error && e.name === "TimeoutError" ? "timeout" : "unavailable", "Impossible de joindre Groq pour lister les modèles.", 503);
  }
  if (!res.ok) throw mapHttp(res.status, await res.text());
  const j = (await res.json()) as { data: { id: string; active?: boolean; context_window?: number; owned_by?: string }[] };
  const liste = j.data.filter((m) => m.active !== false && !NON_CHAT.test(m.id)).map((m) => ({ id: m.id, contexte: m.context_window ?? null, proprietaire: m.owned_by ?? "" })).sort((a, b) => a.id.localeCompare(b.id));
  cacheModeles = { t: Date.now(), liste };
  return liste;
}

/** Choisit le modèle demandé uniquement s'il figure dans la liste réellement disponible chez Groq. */
export async function resoudreModeleGroq(demande?: string) {
  const souhaite = demande || process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL;
  if (!/^[\w.\-/:]{1,80}$/.test(souhaite)) throw new LlmError("bad_request", "Nom de modèle invalide.", 400);
  const liste = await modelesGroq();
  if (liste.some((m) => m.id === souhaite)) return souhaite;
  if (demande) throw new LlmError("bad_request", `Modèle « ${demande} » absent de la liste Groq disponible.`, 400);
  // modèle par défaut retiré chez Groq : repli sur un modèle réellement disponible
  const repli = liste.find((m) => /gpt-oss-120b/.test(m.id)) ?? liste.find((m) => /gpt-oss/.test(m.id)) ?? liste[0];
  if (!repli) throw new LlmError("bad_request", "Aucun modèle de chat disponible sur ce compte Groq.", 400);
  return repli.id;
}

export async function completer(
  messages: ChatMsg[],
  opts: { modele?: string; maxTokens?: number; temperature?: number; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<Completion> {
  const cfg = config();
  if (!cfg.fournisseur) throw new LlmError("not_configured", "Aucun fournisseur d'IA configuré sur le serveur.", 503, "Définissez GROQ_API_KEY (ou ANTHROPIC_API_KEY) dans les variables d'environnement.");
  const t0 = Date.now();
  const signaux = [AbortSignal.timeout(opts.timeoutMs ?? 45_000)];
  if (opts.signal) signaux.push(opts.signal);
  const signal = AbortSignal.any(signaux);

  if (cfg.fournisseur === "groq") {
    const modele = await resoudreModeleGroq(opts.modele);
    let res: Response;
    try {
      res = await fetch(`${GROQ_URL}/chat/completions`, {
        method: "POST",
        headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ model: modele, messages, max_tokens: (opts.maxTokens ?? 1500) + (/gpt-oss|qwen3/.test(modele) ? 1500 : 0), temperature: opts.temperature ?? 0.2, ...(/gpt-oss/.test(modele) ? { reasoning_effort: "low" } : {}) }),
        signal,
      });
    } catch (e) {
      if (opts.signal?.aborted) throw new LlmError("aborted", "Génération interrompue.", 499);
      if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) throw new LlmError("timeout", "Délai dépassé : Groq n'a pas répondu à temps.", 504);
      throw new LlmError("unavailable", "Groq est injoignable depuis le serveur.", 503);
    }
    if (!res.ok) throw mapHttp(res.status, await res.text());
    const j = (await res.json()) as { model?: string; choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } };
    const texte = j.choices?.[0]?.message?.content ?? "";
    if (!texte) throw new LlmError("error", "Réponse vide du fournisseur.", 502);
    return {
      texte, modele: j.model ?? modele, fournisseur: "Groq", latenceMs: Date.now() - t0,
      usage: { prompt: j.usage?.prompt_tokens ?? null, completion: j.usage?.completion_tokens ?? null, total: j.usage?.total_tokens ?? null },
    };
  }

  // Repli Anthropic
  const modele = cfg.modeleParDefaut;
  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
    const r = await client.messages.create(
      { model: modele, max_tokens: opts.maxTokens ?? 1500, system, messages: messages.filter((m) => m.role !== "system") as { role: "user" | "assistant"; content: string }[] },
      { signal },
    );
    return {
      texte: r.content.map((b) => (b.type === "text" ? b.text : "")).join(""), modele, fournisseur: "Anthropic", latenceMs: Date.now() - t0,
      usage: { prompt: r.usage.input_tokens, completion: r.usage.output_tokens, total: r.usage.input_tokens + r.usage.output_tokens },
    };
  } catch (e) {
    if (opts.signal?.aborted) throw new LlmError("aborted", "Génération interrompue.", 499);
    const st = (e as { status?: number }).status;
    if (st) throw mapHttp(st, String((e as Error).message));
    throw new LlmError("unavailable", "Fournisseur injoignable.", 503);
  }
}

export function erreurJson(e: unknown) {
  if (e instanceof LlmError) return { corps: { erreur: e.message, code: e.code, diagnostic: e.diagnostic ?? null }, statut: e.httpStatus };
  console.error("[datapilot] erreur inattendue", e instanceof Error ? e.message : "inconnue");
  return { corps: { erreur: "Erreur interne du serveur.", code: "error", diagnostic: null }, statut: 500 };
}
