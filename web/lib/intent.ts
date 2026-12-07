// Routage des commandes de l'assistant vers de VRAIS traitements (pas de réponses prédéfinies).
export type Scope = "analyse" | "baisse" | "facteurs" | "prevision" | "comparaison" | "decisions" | "rapport" | "anomalies" | "libre";

export const COMMANDES: { id: Scope; icone: string; libelle: string; question: string }[] = [
  { id: "analyse", icone: "chart", libelle: "Analyse mes données de ventes", question: "Analyse mes données et donne les principaux constats." },
  { id: "baisse", icone: "down", libelle: "Explique la baisse des performances", question: "Explique la baisse éventuelle des performances à partir des données." },
  { id: "facteurs", icone: "activity", libelle: "Quels facteurs influencent les résultats ?", question: "Quels facteurs influencent le plus la variable cible ?" },
  { id: "prevision", icone: "trend", libelle: "Prédis les ventes des 3 prochains mois", question: "Commente la prévision à 3 mois et sa fiabilité." },
  { id: "comparaison", icone: "map", libelle: "Compare les performances par région", question: "Compare les performances par région (ou par catégorie principale)." },
  { id: "anomalies", icone: "alert", libelle: "Détecte les anomalies", question: "Quelles anomalies ou valeurs atypiques sont détectées ?" },
  { id: "decisions", icone: "target", libelle: "Propose 3 décisions prioritaires", question: "Propose trois décisions prioritaires justifiées par les données." },
  { id: "rapport", icone: "file", libelle: "Génère un rapport pour la direction", question: "Rédige la synthèse exécutive pour la direction." },
];

const REGLES: [RegExp, Scope][] = [
  [/(prédi|predi|prévi|previ|forecast|prochains? mois|futur)/i, "prevision"],
  [/(rapport|synth[eè]se|direction)/i, "rapport"],
  [/(d[ée]cision|recommand|que faire|priorit)/i, "decisions"],
  [/(anomali|atypique|aberrant|outlier)/i, "anomalies"],
  [/(facteur|influen|corr[ée]l|explique les r[ée]sultats|importance)/i, "facteurs"],
  [/(compar|par r[ée]gion|par produit|par cat[ée]gorie)/i, "comparaison"],
  [/(baisse|chute|recul|diminu|d[ée]grad)/i, "baisse"],
  [/(analyse|r[ée]sume|r[ée]sum[ée]|tendance|synth)/i, "analyse"],
];
export function detecterIntention(texte: string): Scope {
  for (const [re, s] of REGLES) if (re.test(texte)) return s;
  return "libre";
}
