"use client";
// État central DataPilot : projets, données, étapes (statuts réels), filtres, assistant.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { appliquerActions, entrainer, type Action, type ModelResult, type Table } from "./data";
import { lireFichier } from "./files";
import { construireFaits, periodeDonnees, proposerDecisions, type Contexte, type Decision, type Visuel } from "./facts";
import { idbDel, idbGet, idbSet } from "./idb";
import { COMMANDES, detecterIntention, type Scope } from "./intent";
import { appliquerFiltres, detecterColonnes, filtresVides, prevoir, serieMensuelle, type Cols, type Filtres, type Prevision } from "./stats";

export type Vue =
  | "dashboard" | "collecte" | "qualite" | "preparation" | "statistiques" | "visualisation" | "predictions"
  | "interpretation" | "decision" | "assistant" | "rapports" | "historique" | "parametres";
export type EtapeId = "collecte" | "nettoyage" | "preparation" | "analyse" | "prediction" | "decision";
export type Jalon = "en_cours" | "termine" | "erreur";
export type Meta = { modele?: string; fournisseur?: string; usage?: { prompt: number | null; completion: number | null; total: number | null }; latenceMs?: number; sources?: string[]; periode?: string; erreur?: string };
export type Msg = { id: string; role: "user" | "assistant"; content: string; visuels?: Visuel[]; meta?: Meta; date: string };
export type ImportLog = { date: string; nom: string; format: string; taille: number; lignes: number; colonnes: number; statut: "ok" | "erreur"; detail: string };
export type Prep = { dateCol: string | null; target: string | null; features: string[]; confirmee: boolean };
export type Analyse = { id: string; date: string; objectif: string; lignes: number; insights: string | null; journal: string[]; metriques: Record<string, string | number> | null; cible: string | null; interpretation: string | null };

export type Etat = {
  brut: Table | null; propre: Table | null; journal: string[]; fichier: { nom: string; format: string; taille: number; importeLe: string } | null;
  imports: ImportLog[]; jalons: Partial<Record<EtapeId, Jalon>>; erreurs: Partial<Record<EtapeId, string>>;
  propositions: Action[] | null; prep: Prep; filtres: Filtres; objectif: string;
  modele: ModelResult | null; prevision: Prevision | null; analyseLe: string | null;
  insights: string | null; interpretation: string | null; decisions: Decision[]; conversation: Msg[]; historique: Analyse[];
};
const etatVide = (): Etat => ({
  brut: null, propre: null, journal: [], fichier: null, imports: [], jalons: {}, erreurs: {}, propositions: null,
  prep: { dateCol: null, target: null, features: [], confirmee: false }, filtres: filtresVides, objectif: "",
  modele: null, prevision: null, analyseLe: null, insights: null, interpretation: null, decisions: [], conversation: [], historique: [],
});

type Projet = { id: string; nom: string };
type Ctx = {
  S: Etat; vue: Vue; aller: (v: Vue) => void;
  projets: Projet[]; projetId: string; projet: Projet; creerProjet: (nom: string) => void; changerProjet: (id: string) => void; renommerProjet: (nom: string) => void; supprimerProjet: () => Promise<void>;
  base: Table | null; actif: Table | null; cols: Cols; contexte: Contexte | null;
  importer: (f: File) => Promise<void>; toutEffacer: () => Promise<void>;
  appliquerCorrections: (a: Action[]) => void; marquerRevu: () => void; setPropositions: (a: Action[] | null) => void;
  setPrep: (p: Partial<Prep>) => void; setFiltres: (f: Filtres) => void; setObjectif: (o: string) => void;
  lancerModele: (cible?: string, feats?: string[]) => ModelResult | null; lancerPrevision: (h?: number) => Prevision | null; marquerAnalyse: () => void;
  genererDecisions: () => Decision[]; majDecision: (id: string, p: Partial<Decision>) => void;
  setInsights: (t: string) => void; setInterpretation: (t: string) => void; sauverAnalyse: () => void; supprimerAnalyse: (id: string) => void;
  appelIA: (type: "chat" | "insights" | "interpretation" | "rapport" | "nettoyage", faits: Record<string, unknown>, periode: string, question?: string) => Promise<{ texte: string; meta: Meta }>;
  poser: (texte: string, scope?: Scope) => Promise<void>; chargement: boolean; interrompre: () => void; viderConversation: () => void;
  modeleLlm: string; setModeleLlm: (m: string) => void; usage: { jetons: number; appels: number }; chargementProjet: boolean;
  stockage: "ok" | "indisponible"; jalonner: (e: EtapeId, j: Jalon | undefined, erreur?: string) => void;
};
const C = createContext<Ctx | null>(null);
export const useApp = () => { const c = useContext(C); if (!c) throw new Error("useApp hors provider"); return c; };

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now() + Math.random()));
const lsGet = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const lsSet = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export function Provider({ children }: { children: ReactNode }) {
  const [S, setS] = useState<Etat>(etatVide);
  const [vue, aller] = useState<Vue>("dashboard");
  const [projets, setProjets] = useState<Projet[]>([]);
  const [projetId, setProjetId] = useState("");
  const [chargement, setChargement] = useState(false);
  const [chargementProjet, setChargementProjet] = useState(true);
  const [stockage, setStockage] = useState<"ok" | "indisponible">("ok");
  const [modeleLlm, setModeleLlmS] = useState("");
  const [usage, setUsage] = useState({ jetons: 0, appels: 0 });
  const abort = useRef<AbortController | null>(null);
  const pret = useRef(false);

  // ---------------------------------------------------------------- Projets
  useEffect(() => {
    let liste = lsGet<Projet[]>("dp_projets", []);
    if (!liste.length) liste = [{ id: uid(), nom: "Mon premier projet" }];
    lsSet("dp_projets", liste);
    setProjets(liste);
    const cur = lsGet<string>("dp_projet", liste[0].id);
    setProjetId(liste.some((p) => p.id === cur) ? cur : liste[0].id);
    setModeleLlmS(lsGet("dp_modele_llm", ""));
    setUsage(lsGet("dp_usage", { jetons: 0, appels: 0 }));
  }, []);

  useEffect(() => {
    if (!projetId) return;
    pret.current = false;
    setChargementProjet(true);
    lsSet("dp_projet", projetId);
    idbGet<Etat>(`proj:${projetId}`).then((e) => {
      // anciens projets contenant le jeu de démonstration (supprimé) : purgés
      if (e?.fichier?.nom.includes("démonstration")) { idbDel(`proj:${projetId}`); e = undefined; }
      setS(e ? { ...etatVide(), ...e } : etatVide());
      pret.current = true;
      setChargementProjet(false);
    });
  }, [projetId]);

  useEffect(() => {
    if (!pret.current || !projetId) return;
    const t = setTimeout(async () => setStockage((await idbSet(`proj:${projetId}`, S)) ? "ok" : "indisponible"), 700);
    return () => clearTimeout(t);
  }, [S, projetId]);

  const projet = projets.find((p) => p.id === projetId) ?? { id: "", nom: "…" };
  const creerProjet = (nom: string) => {
    const p = { id: uid(), nom: nom.trim() || "Nouveau projet" };
    const l = [...projets, p]; setProjets(l); lsSet("dp_projets", l); setProjetId(p.id); aller("collecte");
  };
  const changerProjet = (id: string) => { setProjetId(id); aller("dashboard"); };
  const renommerProjet = (nom: string) => { const l = projets.map((p) => (p.id === projetId ? { ...p, nom: nom.trim() || p.nom } : p)); setProjets(l); lsSet("dp_projets", l); };
  const supprimerProjet = async () => {
    await idbDel(`proj:${projetId}`);
    let l = projets.filter((p) => p.id !== projetId);
    if (!l.length) l = [{ id: uid(), nom: "Mon premier projet" }];
    setProjets(l); lsSet("dp_projets", l); setProjetId(l[0].id); aller("dashboard");
  };

  // ---------------------------------------------------------------- Données dérivées
  const base = S.propre ?? S.brut;
  const cols: Cols = useMemo(() => {
    const d: Cols = base ? detecterColonnes(base) : { dateCol: null, numCols: [], catCols: [], target: null, regionCol: null, produitCol: null };
    return { ...d, dateCol: S.prep.dateCol && base?.columns.includes(S.prep.dateCol) ? S.prep.dateCol : d.dateCol, target: S.prep.target && base?.columns.includes(S.prep.target) ? S.prep.target : d.target };
  }, [base, S.prep.dateCol, S.prep.target]);
  const actif = useMemo(() => (base ? appliquerFiltres(base, S.filtres, cols.dateCol) : null), [base, S.filtres, cols.dateCol]);
  const contexte: Contexte | null = useMemo(() => (actif ? { table: actif, cols, filtres: S.filtres, modele: S.modele, prevision: S.prevision, nomProjet: projet.nom } : null), [actif, cols, S.filtres, S.modele, S.prevision, projet.nom]);

  const jalon = (e: EtapeId, j: Jalon | undefined, erreur?: string) =>
    setS((s) => { const jalons = { ...s.jalons }; const erreurs = { ...s.erreurs }; if (j) jalons[e] = j; else delete jalons[e]; if (erreur) erreurs[e] = erreur; else delete erreurs[e]; return { ...s, jalons, erreurs }; });

  // ---------------------------------------------------------------- Import
  const nouveauJeu = (t: Table, nom: string, format: string, taille: number) => {
    const d = detecterColonnes(t);
    const log: ImportLog = { date: new Date().toISOString(), nom, format, taille, lignes: t.rows.length, colonnes: t.columns.length, statut: "ok", detail: "Import réussi" };
    setS((s) => ({
      ...s, brut: t, propre: null, journal: [], propositions: null, modele: null, prevision: null, analyseLe: null, insights: null, interpretation: null, decisions: [],
      fichier: { nom, format, taille, importeLe: log.date }, imports: [log, ...s.imports].slice(0, 30), filtres: filtresVides,
      prep: { dateCol: d.dateCol, target: d.target, features: t.columns.filter((c) => c !== d.target).slice(0, 8), confirmee: false },
      jalons: { collecte: "termine" }, erreurs: {},
    }));
  };
  const importer = async (f: File) => {
    try {
      if (f.size > 15 * 1024 * 1024) throw new Error("Fichier trop volumineux (maximum 15 Mo).");
      const t = await lireFichier(f);
      if (!t.columns.length || !t.rows.length) throw new Error("Aucune donnée exploitable dans le fichier.");
      if (t.rows.length > 200_000) throw new Error("Trop de lignes (maximum 200 000).");
      if (t.columns.length > 200) throw new Error("Trop de colonnes (maximum 200).");
      nouveauJeu(t, f.name, f.name.split(".").pop()!.toUpperCase(), f.size);
    } catch (e) {
      const log: ImportLog = { date: new Date().toISOString(), nom: f.name, format: f.name.split(".").pop()?.toUpperCase() ?? "?", taille: f.size, lignes: 0, colonnes: 0, statut: "erreur", detail: (e as Error).message };
      setS((s) => ({ ...s, imports: [log, ...s.imports].slice(0, 30), jalons: s.brut ? s.jalons : { collecte: "erreur" }, erreurs: { ...s.erreurs, collecte: log.detail } }));
    }
  };
  const toutEffacer = async () => {
    for (const p of projets) await idbDel(`proj:${p.id}`);
    try { Object.keys(localStorage).filter((k) => k.startsWith("dp_")).forEach((k) => localStorage.removeItem(k)); sessionStorage.clear(); } catch {}
    location.reload();
  };

  // ---------------------------------------------------------------- Nettoyage / préparation
  const appliquerCorrections = (a: Action[]) => {
    if (!S.brut) return;
    const r = appliquerActions(S.propre ?? S.brut, a);
    setS((s) => ({ ...s, propre: r.table, journal: [...s.journal, ...r.journal], modele: null, prevision: null }));
    jalon("nettoyage", "termine");
  };
  const marquerRevu = () => jalon("nettoyage", "termine");
  const setPropositions = (a: Action[] | null) => setS((s) => ({ ...s, propositions: a }));
  const setPrep = (p: Partial<Prep>) => {
    setS((s) => ({ ...s, prep: { ...s.prep, ...p }, modele: p.target ? null : s.modele, prevision: p.target || p.dateCol ? null : s.prevision }));
    if (!("confirmee" in p)) jalon("preparation", "en_cours"); else if (p.confirmee) jalon("preparation", "termine");
  };
  const setFiltres = (f: Filtres) => setS((s) => ({ ...s, filtres: f }));
  const setObjectif = (o: string) => setS((s) => ({ ...s, objectif: o }));
  const marquerAnalyse = () => { setS((s) => ({ ...s, analyseLe: new Date().toISOString() })); jalon("analyse", "termine"); };

  // ---------------------------------------------------------------- Modèles (locaux, déterministes)
  const lancerModele = (cible?: string, feats?: string[]) => {
    if (!actif) return null;
    const c = cible ?? cols.target; if (!c) return null;
    const f = (feats ?? S.prep.features).filter((x) => x !== c && actif.columns.includes(x));
    try {
      const m = entrainer(actif, c, f.length ? f : actif.columns.filter((x) => x !== c).slice(0, 8));
      setS((s) => ({ ...s, modele: m, interpretation: null })); jalon("prediction", "termine"); return m;
    } catch (e) { jalon("prediction", "erreur", (e as Error).message); return null; }
  };
  const lancerPrevision = (h = 3) => {
    if (!actif || !cols.dateCol || !cols.target) { jalon("prediction", "erreur", "Une colonne de date et une variable cible numérique sont nécessaires."); return null; }
    try {
      const p = prevoir(serieMensuelle(actif, cols.dateCol, cols.target), cols.target, h);
      setS((s) => ({ ...s, prevision: p })); jalon("prediction", "termine"); return p;
    } catch (e) { jalon("prediction", "erreur", (e as Error).message); return null; }
  };

  // ---------------------------------------------------------------- Décisions
  const genererDecisions = () => {
    if (!contexte) return [];
    const nouvelles = proposerDecisions(contexte);
    setS((s) => {
      const gardees = s.decisions.filter((d) => d.statut !== "proposee");
      return { ...s, decisions: [...gardees, ...nouvelles.filter((n) => !gardees.some((g) => g.titre === n.titre))].map((d, i) => ({ ...d, id: d.id.startsWith("d") && d.statut === "proposee" ? `d${i + 1}` : d.id })) };
    });
    jalon("decision", "en_cours");
    return nouvelles;
  };
  const majDecision = (id: string, p: Partial<Decision>) => {
    setS((s) => ({ ...s, decisions: s.decisions.map((d) => (d.id === id ? { ...d, ...p } : d)) }));
    if (p.statut && p.statut !== "proposee") jalon("decision", "termine");
  };

  const setInsights = (t: string) => { setS((s) => ({ ...s, insights: t })); jalon("analyse", "termine"); };
  const setInterpretation = (t: string) => setS((s) => ({ ...s, interpretation: t }));
  const sauverAnalyse = () => setS((s) => ({ ...s, historique: [{ id: uid(), date: new Date().toISOString(), objectif: s.objectif, lignes: (s.propre ?? s.brut)?.rows.length ?? 0, insights: s.insights, journal: s.journal, metriques: s.modele?.metriques ?? null, cible: s.modele?.cible ?? null, interpretation: s.interpretation }, ...s.historique].slice(0, 50) }));
  const supprimerAnalyse = (id: string) => setS((s) => ({ ...s, historique: s.historique.filter((a) => a.id !== id) }));

  // ---------------------------------------------------------------- Appels serveur (assistant)
  const setModeleLlm = (m: string) => { setModeleLlmS(m); lsSet("dp_modele_llm", m); };
  const compter = (u?: Meta["usage"]) => setUsage((x) => { const n = { jetons: x.jetons + (u?.total ?? 0), appels: x.appels + 1 }; lsSet("dp_usage", n); return n; });

  const appelIA: Ctx["appelIA"] = async (type, faits, periode, question) => {
    const ctrl = new AbortController(); abort.current = ctrl;
    const hist = S.conversation.slice(-8).filter((m) => !m.meta?.erreur).map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
    const r = await fetch("/api/assistant", {
      method: "POST", headers: { "content-type": "application/json" }, signal: ctrl.signal,
      body: JSON.stringify({ type, question, historique: type === "chat" ? hist : [], faits, projet: projet.nom, periode, modele: modeleLlm || undefined }),
    });
    const j = await r.json().catch(() => ({ erreur: `Réponse illisible (HTTP ${r.status})` }));
    if (!r.ok) throw Object.assign(new Error(j.erreur ?? `Erreur HTTP ${r.status}`), { code: j.code, diagnostic: j.diagnostic });
    compter(j.usage);
    return { texte: j.texte as string, meta: { modele: j.modele, fournisseur: j.fournisseur, usage: j.usage, latenceMs: j.latenceMs } };
  };

  const poser = async (texte: string, scopeForce?: Scope) => {
    if (!contexte || chargement) return;
    const scope = scopeForce ?? detecterIntention(texte);
    const question = texte.trim() || COMMANDES.find((c) => c.id === scope)?.question || "";
    const user: Msg = { id: uid(), role: "user", content: question, date: new Date().toISOString() };
    setS((s) => ({ ...s, conversation: [...s.conversation, user] }));
    setChargement(true);
    try {
      // 1. Traitements déterministes déclenchés par la commande
      let ctx = contexte; const extra: Record<string, unknown> = {};
      if (scope === "prevision" || scope === "rapport") {
        const p = lancerPrevision(3);
        if (p) ctx = { ...ctx, prevision: p }; else extra.prevision_indisponible = "Série temporelle insuffisante ou colonnes date/cible absentes : aucune prévision chiffrée n'a pu être produite.";
      }
      if (scope === "facteurs") { const m = ctx.modele ?? lancerModele(); if (m) ctx = { ...ctx, modele: m }; else extra.modele_indisponible = "Entraînement impossible avec les colonnes actuelles."; }
      if (scope === "decisions" || scope === "rapport") { genererDecisions(); }
      const cadrage = scope === "libre" ? "analyse" : scope === "rapport" ? "decisions" : scope;
      const F = construireFaits(ctx, cadrage === "anomalies" ? "analyse" : (cadrage as Parameters<typeof construireFaits>[1]));
      if (scope === "decisions" || scope === "rapport") F.faits.decisions_proposees = proposerDecisions(ctx).map((d) => ({ titre: d.titre, priorite: d.priorite, justification: d.justification, incertitude: d.incertitude }));
      Object.assign(F.faits, extra);
      // 2. Commentaire du LLM sur les résultats calculés
      const { texte: rep, meta } = await appelIA(scope === "rapport" ? "rapport" : "chat", F.faits, F.periode, question);
      const bot: Msg = { id: uid(), role: "assistant", content: rep, visuels: F.visuels, meta: { ...meta, sources: F.sources, periode: F.periode }, date: new Date().toISOString() };
      setS((s) => ({ ...s, conversation: [...s.conversation, bot] }));
      if (scope === "analyse") setS((s) => ({ ...s, insights: rep }));
      if (scope === "rapport") aller("rapports");
    } catch (e) {
      const err = e as Error & { code?: string; diagnostic?: string };
      if (err.name === "AbortError") { setS((s) => ({ ...s, conversation: [...s.conversation, { id: uid(), role: "assistant", content: "_Génération interrompue._", date: new Date().toISOString(), meta: { erreur: "interrompu" } }] })); }
      else setS((s) => ({ ...s, conversation: [...s.conversation, { id: uid(), role: "assistant", content: `**Impossible d'obtenir une réponse.** ${err.message}${err.diagnostic ? `\n\n${err.diagnostic}` : ""}`, date: new Date().toISOString(), meta: { erreur: err.code ?? "erreur" } }] }));
    } finally { setChargement(false); abort.current = null; }
  };
  const interrompre = () => abort.current?.abort();
  const viderConversation = () => setS((s) => ({ ...s, conversation: [] }));

  const v: Ctx = {
    S, vue, aller, projets, projetId, projet, creerProjet, changerProjet, renommerProjet, supprimerProjet, base, actif, cols, contexte,
    importer, toutEffacer, appliquerCorrections, marquerRevu, setPropositions, setPrep, setFiltres, setObjectif, lancerModele, lancerPrevision, marquerAnalyse,
    genererDecisions, majDecision, setInsights, setInterpretation, sauverAnalyse, supprimerAnalyse, appelIA, poser, chargement, interrompre, viderConversation,
    modeleLlm, setModeleLlm, usage, chargementProjet, stockage, jalonner: jalon,
  };
  return <C.Provider value={v}>{children}</C.Provider>;
}

/** Statut réel de chaque étape, déduit de l'état du projet. */
export function statutEtape(S: Etat, e: EtapeId): "non_commencee" | "en_cours" | "terminee" | "erreur" {
  const j = S.jalons[e];
  if (j === "erreur") return "erreur";
  if (j === "termine") return "terminee";
  if (j === "en_cours") return "en_cours";
  return "non_commencee";
}
export { periodeDonnees };
