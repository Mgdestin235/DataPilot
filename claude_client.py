"""Client Claude pour DataPilot — toutes les interactions avec l'API Anthropic."""

import json

import anthropic

MODEL = "claude-opus-4-8"

SYSTEM_PROMPT = """Tu es l'assistant Data Science de DataPilot, une application d'analyse de données.
L'utilisateur est un data scientist : ton rôle est de proposer, le sien est de valider et superviser.

Règles :
- Réponds toujours en français, de façon claire et orientée décision.
- Ne jamais inventer de données : si une information manque, dis-le.
- Signale toute limite des données (échantillon trop petit, biais, valeurs manquantes).
- Pour les insights, donne 3 à 5 points majeurs, chacun en une ou deux phrases.
"""

CLEANING_SCHEMA = {
    "type": "object",
    "properties": {
        "actions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "titre": {"type": "string"},
                    "description": {"type": "string"},
                    "type": {
                        "type": "string",
                        "enum": [
                            "supprimer_doublons",
                            "supprimer_colonne",
                            "imputer_mediane",
                            "imputer_mode",
                            "supprimer_lignes_vides",
                            "convertir_numerique",
                            "convertir_date",
                            "normaliser_texte",
                        ],
                    },
                    "colonne": {"type": ["string", "null"]},
                },
                "required": ["id", "titre", "description", "type", "colonne"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["actions"],
    "additionalProperties": False,
}


def get_client(api_key: str) -> anthropic.Anthropic:
    return anthropic.Anthropic(api_key=api_key)


def _df_context(df, max_rows: int = 15) -> str:
    """Résumé compact du DataFrame envoyé à Claude (jamais le fichier entier)."""
    lines = [
        f"Dimensions : {df.shape[0]} lignes x {df.shape[1]} colonnes",
        "",
        "Colonnes (type, valeurs manquantes, exemples) :",
    ]
    for col in df.columns:
        missing = int(df[col].isna().sum())
        sample_vals = df[col].dropna().head(3).tolist()
        lines.append(f"- {col} ({df[col].dtype}) : {missing} manquantes, ex. {sample_vals}")
    lines.append("")
    lines.append("Statistiques descriptives (colonnes numériques) :")
    try:
        lines.append(df.describe().round(3).to_string())
    except Exception:
        lines.append("(aucune colonne numérique)")
    lines.append("")
    lines.append(f"Aperçu des {max_rows} premières lignes :")
    lines.append(df.head(max_rows).to_string())
    return "\n".join(lines)


def analyser(client: anthropic.Anthropic, df, objectif: str) -> str:
    """Analyse exploratoire : insights majeurs en langage métier."""
    response = client.messages.create(
        model=MODEL,
        max_tokens=4096,
        system=SYSTEM_PROMPT,
        messages=[{
            "role": "user",
            "content": (
                f"Objectif métier de l'utilisateur : {objectif or 'non précisé'}\n\n"
                f"Voici le résumé du jeu de données :\n\n{_df_context(df)}\n\n"
                "Fais une analyse exploratoire : qualité des données, tendances, "
                "corrélations probables, et 3 à 5 insights majeurs orientés décision."
            ),
        }],
    )
    return "".join(b.text for b in response.content if b.type == "text")


def proposer_nettoyage(client: anthropic.Anthropic, df) -> list[dict]:
    """Demande à Claude une liste structurée d'actions de nettoyage à valider."""
    response = client.messages.create(
        model=MODEL,
        max_tokens=4096,
        system=SYSTEM_PROMPT,
        output_config={"format": {"type": "json_schema", "schema": CLEANING_SCHEMA}},
        messages=[{
            "role": "user",
            "content": (
                f"Voici le résumé du jeu de données :\n\n{_df_context(df)}\n\n"
                "Propose une liste d'actions de nettoyage concrètes. "
                "Chaque action doit utiliser un des types autorisés du schéma et viser "
                "une colonne précise quand c'est pertinent (sinon colonne = null). "
                "Ne propose que des actions réellement justifiées par les données."
            ),
        }],
    )
    text = next(b.text for b in response.content if b.type == "text")
    return json.loads(text)["actions"]


def interpreter_modele(client: anthropic.Anthropic, resume_modele: str, objectif: str) -> str:
    """Interprétation des résultats du modèle en langage métier."""
    response = client.messages.create(
        model=MODEL,
        max_tokens=4096,
        system=SYSTEM_PROMPT,
        messages=[{
            "role": "user",
            "content": (
                f"Objectif métier : {objectif or 'non précisé'}\n\n"
                f"Résultats du modèle entraîné localement :\n\n{resume_modele}\n\n"
                "Interprète ces résultats pour un décideur : qualité du modèle, "
                "variables les plus importantes, limites, et recommandations. "
                "Termine par une phrase indiquant si le modèle est exploitable ou non."
            ),
        }],
    )
    return "".join(b.text for b in response.content if b.type == "text")


def chat(client: anthropic.Anthropic, df, historique: list[dict], question: str) -> str:
    """Discussion libre avec Claude à propos du jeu de données."""
    messages = [{
        "role": "user",
        "content": f"Contexte — résumé du jeu de données actuel :\n\n{_df_context(df, max_rows=5)}",
    }, {
        "role": "assistant",
        "content": "Bien reçu, j'ai le contexte du jeu de données. Quelle est votre question ?",
    }]
    messages.extend(historique)
    messages.append({"role": "user", "content": question})
    response = client.messages.create(
        model=MODEL,
        max_tokens=4096,
        system=SYSTEM_PROMPT,
        messages=messages,
    )
    return "".join(b.text for b in response.content if b.type == "text")
