// Construction des FAITS (calculs déterministes) transmis à l'assistant, et des décisions proposées.
// Les données brutes ne sont jamais envoyées : uniquement des agrégats, hors colonnes sensibles.
import { colType, type ModelResult, type Table } from "./data";
import {
  correlations, decrire, detecterAnomalies, detecterColonnes, estSensible, grouper, rapportQualite, resumeFiltres,
  serieMensuelle, variationPct, r1, type Cols, type Filtres, type Groupe, type Point, type Prevision,
} from "./stats";

export type Decision = {
  id: string; titre: string; justification: string; priorite: "haute" | "moyenne" | "basse"; incertitude: string;
  type: "constat" | "risque" | "action"; statut: "proposee" | "acceptee" | "modifiee" | "rejetee"; note?: string;
};
export type Visuel =
  | { type: "table"; titre: string; colonnes: string[]; lignes: (string | number)[][] }
  | { type: "line"; titre: string; series: { nom: string; points: Point[]; pointille?: boolean }[] }
  | { type: "bars"; titre: string; items: { label: string; valeur: number }[] };

export type Contexte = { table: Table; cols: Cols; filtres: Filtres; modele: ModelResult | null; prevision: Prevision | null; nomProjet: string };
export type Faits = { faits: Record<string, unknown>; sources: string[]; periode: string; visuels: Visuel[] };

const colsAnalysables = (t: Table, c: Cols) => c.numCols.filter((n) => !estSensible(n));

export function periodeDonnees(c: Contexte) {
  if (!c.cols.dateCol) return resumeFiltres(c.filtres);
  const s = serieMensuelle(c.table, c.cols.dateCol, c.cols.target ?? c.cols.numCols[0] ?? "");
  const p = s.length ? `${s[0].x} → ${s[s.length - 1].x}` : "période inconnue";
  return `${p} · filtres : ${resumeFiltres(c.filtres)}`;
}

function tendancesParGroupe(c: Contexte, col: string) {
  if (!c.cols.dateCol || !c.cols.target) return [];
  const vals = [...new Set(c.table.rows.map((r) => String(r[col])))];
  return vals.map((v) => {
    const sub: Table = { columns: c.table.columns, rows: c.table.rows.filter((r) => String(r[col]) === v) };
    const s = serieMensuelle(sub, c.cols.dateCol!, c.cols.target!);
    return { cle: v, variationPct: variationPct(s), serie: s };
  }).filter((x) => x.variationPct !== null);
}

export function construireFaits(c: Contexte, scope: "resume" | "analyse" | "baisse" | "facteurs" | "prevision" | "comparaison" | "decisions"): Faits {
  const { table: t, cols } = c;
  const cible = cols.target;
  const dims = cols.catCols;
  const faits: Record<string, unknown> = {
    jeu_de_donnees: { lignes: t.rows.length, colonnes: t.columns.filter((x) => !estSensible(x)), colonnes_exclues_car_sensibles: t.columns.filter(estSensible).length },
    variable_cible_detectee: cible, colonne_date: cols.dateCol, filtres_actifs: resumeFiltres(c.filtres),
  };
  const sources = [`Jeu de données du projet « ${c.nomProjet} » (${t.rows.length} lignes après filtres)`];
  const visuels: Visuel[] = [];
  const serie = cols.dateCol && cible ? serieMensuelle(t, cols.dateCol, cible) : [];

  if (["resume", "analyse", "baisse", "decisions", "prevision"].includes(scope) && serie.length) {
    faits.serie_mensuelle = { variable: cible, periodes: serie.length, debut: serie[0].x, fin: serie[serie.length - 1].x, valeurs: serie.slice(-24), variation_3_derniers_mois_vs_3_precedents_pct: variationPct(serie) };
    visuels.push({ type: "line", titre: `Évolution mensuelle — ${cible}`, series: [{ nom: cible!, points: serie }] });
    sources.push(`Série mensuelle de « ${cible} » agrégée par somme`);
  }
  if (["analyse", "comparaison", "baisse", "decisions"].includes(scope) && cible) {
    const choisies = scope === "comparaison" ? [cols.regionCol ?? dims[0]].filter(Boolean) as string[] : dims.slice(0, 3);
    const comp: Record<string, unknown> = {};
    for (const d of choisies) {
      const g = grouper(t, d, cible);
      const tend = tendancesParGroupe(c, d);
      comp[d] = g.map((x) => ({ ...x, variation_3m_pct: tend.find((y) => y.cle === x.cle)?.variationPct ?? null }));
      visuels.push({ type: "table", titre: `${cible} par ${d}`, colonnes: [d, "Somme", "Moyenne", "Part %", "Variation 3 mois %"], lignes: (comp[d] as (Groupe & { variation_3m_pct: number | null })[]).map((x) => [x.cle, x.somme, x.moyenne, x.part, x.variation_3m_pct ?? "n/d"]) });
      sources.push(`Agrégation de « ${cible} » par « ${d} »`);
    }
    faits.comparaisons = comp;
  }
  if (["analyse", "decisions", "baisse"].includes(scope)) {
    const q = rapportQualite(t);
    faits.qualite = { score: q.score, methode: q.methode, problemes: q.problemes.slice(0, 10).map((p) => ({ type: p.type, colonne: p.colonne, nombre: p.nombre, gravite: p.gravite })) };
    const an = detecterAnomalies(t, colsAnalysables(t, cols));
    faits.anomalies_IQR = an.slice(0, 6);
    sources.push("Rapport qualité et détection d'anomalies (IQR 1,5)");
  }
  if (["analyse", "facteurs"].includes(scope)) {
    const nc = colsAnalysables(t, cols);
    faits.statistiques = nc.slice(0, 8).map((n) => decrire(t, n));
    const cor = correlations(t, nc);
    faits.correlations_principales = (cible ? cor.filter((x) => x.a === cible || x.b === cible) : cor).slice(0, 8);
    sources.push("Statistiques descriptives et corrélations de Pearson");
  }
  if (scope === "facteurs" && c.modele) {
    faits.modele = { cible: c.modele.cible, metriques: c.modele.metriques, importances_par_permutation: c.modele.importances };
    sources.push("Modèle RandomForest (importance par permutation) entraîné dans le navigateur");
  }
  if (c.prevision && ["prevision", "decisions", "resume"].includes(scope)) {
    const p = c.prevision;
    faits.prevision_statistique = { modele: p.modele, cible: p.cible, horizon_mois: p.horizon, periode_entrainement: p.periodeEntrainement, observations: p.nObservations, valeurs_prevues: p.prevues, metriques_validation: p.metriques, limites: p.limites };
    visuels.push({ type: "line", titre: `Prévision — ${p.cible}`, series: [{ nom: "Réel", points: p.historique }, { nom: "Prévision", points: [p.historique[p.historique.length - 1], ...p.prevues.map((x) => ({ x: x.x, y: x.y }))], pointille: true }] });
    sources.push(`Prévision ${p.modele}`);
  }
  return { faits, sources, periode: periodeDonnees(c), visuels };
}

// ---------------------------------------------------------------- Décisions proposées (règles déterministes, justifiées par les chiffres)
export function proposerDecisions(c: Contexte): Decision[] {
  const out: Decision[] = [];
  const { table: t, cols } = c;
  const cible = cols.target;
  let n = 0;
  const add = (d: Omit<Decision, "id" | "statut">) => out.push({ ...d, id: `d${++n}`, statut: "proposee" });
  if (cols.dateCol && cible) {
    const s = serieMensuelle(t, cols.dateCol, cible);
    const v = variationPct(s);
    if (v !== null) {
      if (v >= 5) add({ type: "constat", titre: `${cible} en hausse de ${v} %`, justification: `Les 3 derniers mois (${s[s.length - 3].x} → ${s[s.length - 1].x}) dépassent de ${v} % les 3 mois précédents.`, priorite: "basse", incertitude: "Comparaison sur deux fenêtres de 3 mois : sensible à la saisonnalité." });
      else if (v <= -5) add({ type: "risque", titre: `Baisse de ${Math.abs(v)} % de ${cible}`, justification: `Les 3 derniers mois sont inférieurs de ${Math.abs(v)} % aux 3 mois précédents.`, priorite: "haute", incertitude: "La cause n'est pas établie par les données : à investiguer avant d'agir." });
      else add({ type: "constat", titre: `${cible} globalement stable`, justification: `Variation de ${v} % entre les deux dernières fenêtres de 3 mois.`, priorite: "basse", incertitude: "Fenêtre courte." });
    }
    for (const d of cols.catCols.slice(0, 2)) {
      const g = grouper(t, d, cible);
      if (g[0] && g[0].part >= 40) add({ type: "risque", titre: `Concentration sur « ${g[0].cle} » (${d})`, justification: `${g[0].cle} pèse ${g[0].part} % du total de ${cible}.`, priorite: g[0].part >= 60 ? "haute" : "moyenne", incertitude: "Dépend du périmètre filtré." });
      const tend = tendancesParGroupe(c, d).sort((a, b) => (a.variationPct ?? 0) - (b.variationPct ?? 0));
      const pire = tend[0];
      if (pire && (pire.variationPct ?? 0) <= -5) add({ type: "action", titre: `Cibler « ${pire.cle} » (${d}) : action corrective`, justification: `${pire.cle} recule de ${Math.abs(pire.variationPct!)} % (3 derniers mois vs 3 précédents). Lancer une analyse détaillée et une action ciblée.`, priorite: "haute", incertitude: "Le facteur explicatif (prix, concurrence, stock…) doit être confirmé." });
      const meilleur = tend[tend.length - 1];
      if (meilleur && (meilleur.variationPct ?? 0) >= 10 && meilleur !== pire) add({ type: "action", titre: `Capitaliser sur « ${meilleur.cle} » (${d})`, justification: `${meilleur.cle} progresse de ${meilleur.variationPct} % : renforcer la disponibilité et le soutien commercial.`, priorite: "moyenne", incertitude: "Tendance sur 3 mois, à confirmer." });
    }
  }
  const q = rapportQualite(t);
  if (q.score < 90) add({ type: "action", titre: "Améliorer la qualité des données", justification: `Score qualité : ${q.score}/100 (${q.problemes.length} points relevés).`, priorite: q.score < 70 ? "haute" : "moyenne", incertitude: "Le score est un indicateur composite (voir méthode)." });
  const an = detecterAnomalies(t, c.cols.numCols);
  if (an.length) add({ type: "risque", titre: "Valeurs atypiques à vérifier", justification: `${an.reduce((s, a) => s + a.nombre, 0)} valeurs hors seuil IQR, notamment dans « ${an[0].colonne} ».`, priorite: "basse", incertitude: "Atypique ne veut pas dire erroné." });
  if (c.prevision) {
    const p = c.prevision, last = p.historique[p.historique.length - 1].y, fin = p.prevues[p.prevues.length - 1].y;
    const ev = last ? r1((100 * (fin - last)) / Math.abs(last)) : 0;
    add({ type: "constat", titre: `Prévision à ${p.horizon} mois : ${ev >= 0 ? "+" : ""}${ev} % vs dernier mois`, justification: `${p.modele}. Validation : ${Object.entries(p.metriques).slice(0, 2).map(([k, v]) => `${k} ${v}`).join(", ")}.`, priorite: "moyenne", incertitude: p.limites[0] });
  }
  return out;
}

export const typeColonne = colType;
