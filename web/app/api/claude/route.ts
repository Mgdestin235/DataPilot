import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 120;

const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-4-8";

const SYSTEM = `Tu es l'assistant Data Science de DataPilot, une application d'analyse de données.
L'utilisateur est un data scientist : ton rôle est de proposer, le sien est de valider et superviser.

Règles :
- Réponds toujours en français, de façon claire et orientée décision.
- Ne jamais inventer de données : si une information manque, dis-le.
- Signale toute limite des données (échantillon trop petit, biais, valeurs manquantes).
- Pour les insights, donne 3 à 5 points majeurs, chacun en une ou deux phrases.`;

const TYPES = [
  "supprimer_doublons",
  "supprimer_colonne",
  "imputer_mediane",
  "imputer_mode",
  "supprimer_lignes_vides",
  "convertir_numerique",
  "convertir_date",
  "normaliser_texte",
];

type Msg = { role: "user" | "assistant"; content: string };

export async function POST(req: NextRequest) {
  const apiKey = req.headers.get("x-api-key") || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Clé API Anthropic manquante." }, { status: 401 });

  let body: { action: string; contexte?: string; objectif?: string; resumeModele?: string; historique?: Msg[]; question?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const client = new Anthropic({ apiKey });
  const ask = async (messages: Msg[], maxTokens = 3000) => {
    const r = await client.messages.create({ model: MODEL, max_tokens: maxTokens, system: SYSTEM, messages });
    return r.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  };
  const obj = body.objectif || "non précisé";

  try {
    if (body.action === "analyser") {
      const texte = await ask([
        {
          role: "user",
          content: `Objectif métier de l'utilisateur : ${obj}\n\nVoici le résumé du jeu de données :\n\n${body.contexte}\n\nFais une analyse exploratoire : qualité des données, tendances, corrélations probables, et 3 à 5 insights majeurs orientés décision.`,
        },
      ]);
      return NextResponse.json({ texte });
    }

    if (body.action === "nettoyage") {
      const brut = await ask([
        {
          role: "user",
          content: `Voici le résumé du jeu de données :\n\n${body.contexte}\n\nPropose une liste d'actions de nettoyage concrètes, uniquement si elles sont justifiées par les données.
Réponds UNIQUEMENT par un JSON valide, sans texte autour, de la forme :
{"actions":[{"id":"a1","titre":"...","description":"...","type":"<type>","colonne":"<nom de colonne ou null>"}]}
Types autorisés : ${TYPES.join(", ")}.
"colonne" doit être null pour supprimer_doublons et supprimer_lignes_vides, et un nom de colonne exact pour les autres.`,
        },
      ]);
      const m = brut.match(/\{[\s\S]*\}/);
      if (!m) throw new Error("Réponse de Claude illisible.");
      const actions = (JSON.parse(m[0]).actions as { type: string }[]).filter((a) => TYPES.includes(a.type));
      return NextResponse.json({ actions });
    }

    if (body.action === "interpreter") {
      const texte = await ask([
        {
          role: "user",
          content: `Objectif métier : ${obj}\n\nRésultats du modèle entraîné dans le navigateur :\n\n${body.resumeModele}\n\nInterprète ces résultats pour un décideur : qualité du modèle, variables les plus importantes, limites, et recommandations. Termine par une phrase indiquant si le modèle est exploitable ou non.`,
        },
      ]);
      return NextResponse.json({ texte });
    }

    if (body.action === "chat") {
      const texte = await ask([
        { role: "user", content: `Contexte — résumé du jeu de données actuel :\n\n${body.contexte}` },
        { role: "assistant", content: "Bien reçu, j'ai le contexte du jeu de données. Quelle est votre question ?" },
        ...(body.historique ?? []),
        { role: "user", content: body.question ?? "" },
      ]);
      return NextResponse.json({ texte });
    }

    return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Erreur inconnue";
    return NextResponse.json({ error: `Erreur API : ${msg}` }, { status: 500 });
  }
}
