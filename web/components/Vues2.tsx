"use client";
import { useMemo, useRef, useState } from "react";
import { Ic } from "./Icon";
import { construireFaits, type Decision } from "@/lib/facts";
import { useApp, type Meta } from "@/lib/store";
import { correlations, decrire, detecterAnomalies, grouper, histogramme, serieMensuelle, valeursDistinctes, variationPct, r1 } from "@/lib/stats";
import { Bars, Donut, Histo, LineChart, exporterGraphique } from "./charts";
import { Badge, BarreFiltres, Md, Tableau, TableauDonnees, Titre, VideDonnees } from "./Common";

function MetaLigne({ m }: { m?: Meta }) {
  if (!m) return null;
  return <p className="muted">Généré par {m.fournisseur} · {m.modele} · {m.latenceMs} ms{m.usage?.total ? ` · ${m.usage.total} jetons` : ""} — commentaire de l&apos;IA sur des résultats calculés par la plateforme.</p>;
}

// ---------------------------------------------------------------- Analyse statistique
export function Statistiques() {
  const { S, actif, cols, contexte, marquerAnalyse, setInsights, appelIA } = useApp();
  const [col, setCol] = useState("");
  const [meta, setMeta] = useState<Meta>();
  const [att, setAtt] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const nc = cols.numCols;
  const choisie = col && nc.includes(col) ? col : cols.target ?? nc[0] ?? "";
  const descs = useMemo(() => (actif ? nc.map((c) => decrire(actif, c)) : []), [actif, nc]);
  const cor = useMemo(() => (actif ? correlations(actif, nc) : []), [actif, nc]);
  const serie = useMemo(() => (actif && cols.dateCol && cols.target ? serieMensuelle(actif, cols.dateCol, cols.target) : []), [actif, cols]);
  if (!actif || !contexte) return (<><Titre>Analyse statistique</Titre><VideDonnees /></>);
  const expliquer = async () => {
    setAtt(true); setErr(null);
    try {
      const F = construireFaits(contexte, "analyse");
      const r = await appelIA("insights", F.faits, F.periode);
      setInsights(r.texte); setMeta(r.meta);
    } catch (e) { setErr((e as Error).message); } finally { setAtt(false); }
  };
  return (
    <>
      <Titre sous="Tous les chiffres sont calculés de façon déterministe ; l'IA ne fait que les expliquer." actions={<><button className="primary" onClick={marquerAnalyse}><Ic n="play" m />Lancer l&apos;analyse statistique</button><button onClick={expliquer} disabled={att}>{att ? "L'IA rédige…" : <><Ic n="sparkles" m />Expliquer avec l'IA</>}</button></>}>Analyse statistique</Titre>
      <BarreFiltres />
      {S.analyseLe && <p className="muted">Dernière analyse validée : {new Date(S.analyseLe).toLocaleString("fr-FR")}</p>}
      {err && <div className="alerte err" role="alert">{err}</div>}
      {S.insights && <div className="card ia"><h2><Ic n="sparkles" m />Lecture par l&apos;IA</h2><Md>{S.insights}</Md><MetaLigne m={meta} /></div>}
      <h2>Statistiques descriptives</h2>
      <p className="muted">Source : {actif.rows.length} lignes filtrées · méthode : moyenne, écart-type (n−1), quartiles par interpolation linéaire.</p>
      <Tableau colonnes={["Colonne", "n", "Manquantes", "Moyenne", "Écart-type", "Min", "Q25", "Médiane", "Q75", "Max"]} lignes={descs.map((d) => [d.colonne, d.n, d.manquantes, d.moyenne, d.ecartType, d.min, d.q25, d.mediane, d.q75, d.max])} />
      {nc.length > 0 && (
        <div className="grille2">
          <section className="card"><h2>Distribution</h2><select value={choisie} onChange={(e) => setCol(e.target.value)} aria-label="Colonne">{nc.map((c) => <option key={c}>{c}</option>)}</select><Histo bins={histogramme(actif, choisie)} /><p className="muted">Histogramme en 12 classes de largeur égale.</p></section>
          <section className="card"><h2>Corrélations (Pearson)</h2><Tableau colonnes={["Variable A", "Variable B", "r", "n"]} lignes={cor.slice(0, 10).map((c) => [c.a, c.b, c.r, c.n])} /><p className="muted">Corrélation ≠ causalité. |r| &gt; 0,7 : lien linéaire fort.</p></section>
        </div>
      )}
      {cols.target && cols.catCols.length > 0 && (<><h2>Comparaisons — {cols.target}</h2><div className="grille2">{cols.catCols.slice(0, 2).map((d) => <section key={d} className="card"><h3>Par {d}</h3><Tableau colonnes={[d, "Somme", "Moyenne", "Part %", "n"]} lignes={grouper(actif, d, cols.target!).map((g) => [g.cle, g.somme, g.moyenne, g.part, g.n])} /></section>)}</div></>)}
      {serie.length > 1 && (<><h2>Analyse temporelle — {cols.target}</h2><p className="muted">Variation 3 derniers mois vs 3 précédents : <b>{variationPct(serie) ?? "n/d"} %</b></p><Tableau colonnes={["Période", cols.target!, "Variation vs période précédente %"]} lignes={serie.map((s, i) => [s.x, s.y, i ? r1((100 * (s.y - serie[i - 1].y)) / Math.abs(serie[i - 1].y || 1)) : "—"])} max={36} /></>)}
    </>
  );
}

// ---------------------------------------------------------------- Visualisation
export function Visualisation() {
  const { S, actif, cols } = useApp();
  const [type, setType] = useState<"courbe" | "comparaison" | "barres" | "distribution" | "anneau">("courbe");
  const [num, setNum] = useState("");
  const [dim, setDim] = useState("");
  const [zoom, setZoom] = useState<[number, number]>([0, 1]);
  const zone = useRef<HTMLDivElement>(null);
  if (!actif) return (<><Titre>Visualisation</Titre><VideDonnees /></>);
  const v = num && cols.numCols.includes(num) ? num : cols.target ?? cols.numCols[0] ?? "";
  const d = dim && cols.catCols.includes(dim) ? dim : cols.regionCol ?? cols.catCols[0] ?? "";
  const periodes = cols.dateCol && v ? serieMensuelle(actif, cols.dateCol, v) : [];
  const comp = cols.dateCol && v && d ? valeursDistinctes(actif, d).slice(0, 5).map((val) => ({ nom: val, points: serieMensuelle({ columns: actif.columns, rows: actif.rows.filter((r) => String(r[d]) === val) }, cols.dateCol!, v) })) : [];
  const grp = d && v ? grouper(actif, d, v) : [];
  const prev = S.prevision && S.prevision.cible === v ? S.prevision : null;
  const xsAll = periodes.map((p) => p.x);
  return (
    <>
      <Titre sous="Les filtres sont partagés avec le tableau de bord. Les prévisions sont tracées en pointillés." actions={<button onClick={() => zone.current && exporterGraphique(zone.current, `datapilot-${type}`)}><Ic n="download" m />Exporter en PNG</button>}>Visualisation</Titre>
      <BarreFiltres />
      <div className="card">
        <div className="row">
          <label className="inline">Graphique <select value={type} onChange={(e) => setType(e.target.value as typeof type)}><option value="courbe">Courbe (évolution)</option><option value="comparaison">Comparaison de séries</option><option value="barres">Barres par catégorie</option><option value="anneau">Répartition (anneau)</option><option value="distribution">Distribution</option></select></label>
          <label className="inline">Variable <select value={v} onChange={(e) => setNum(e.target.value)}>{cols.numCols.map((c) => <option key={c}>{c}</option>)}</select></label>
          {["comparaison", "barres", "anneau"].includes(type) && <label className="inline">Par <select value={d} onChange={(e) => setDim(e.target.value)}>{cols.catCols.map((c) => <option key={c}>{c}</option>)}</select></label>}
        </div>
        {["courbe", "comparaison"].includes(type) && xsAll.length > 2 && (
          <div className="row"><label className="inline">Zoom début<input type="range" min={0} max={90} value={Math.round(zoom[0] * 100)} onChange={(e) => setZoom([Math.min(+e.target.value / 100, zoom[1] - 0.1), zoom[1]])} /></label><label className="inline">fin<input type="range" min={10} max={100} value={Math.round(zoom[1] * 100)} onChange={(e) => setZoom([zoom[0], Math.max(+e.target.value / 100, zoom[0] + 0.1)])} /></label><button className="lien" onClick={() => setZoom([0, 1])}>Dézoomer</button></div>
        )}
        <div ref={zone}>
          {type === "courbe" && <LineChart zoom={zoom} titre={`Évolution de ${v}`} series={[{ nom: `${v} (réel)`, points: periodes }, ...(prev ? [{ nom: `${v}`, pointille: true, points: [periodes[periodes.length - 1], ...prev.prevues.map((p) => ({ x: p.x, y: p.y }))], bande: prev.intervalle ? prev.prevues.map((p) => ({ x: p.x, bas: p.bas!, haut: p.haut! })) : undefined }] : [])]} />}
          {type === "comparaison" && <LineChart zoom={zoom} titre={`${v} par ${d}`} series={comp} />}
          {type === "barres" && <Bars items={grp.map((g) => ({ label: g.cle, valeur: g.somme }))} />}
          {type === "anneau" && <Donut items={grp.map((g) => ({ label: g.cle, valeur: g.somme }))} centre={Math.round(grp.reduce((s, g) => s + g.somme, 0)).toLocaleString("fr-FR")} sous={v} />}
          {type === "distribution" && <Histo bins={histogramme(actif, v)} />}
        </div>
        <p className="muted">Source : {actif.rows.length} lignes filtrées{type !== "distribution" && type !== "courbe" ? "" : ""}. {prev ? `Prévision : ${prev.modele}.` : "Aucune prévision superposée (lancez-en une dans Prédictions IA)."}</p>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Prédictions
export function Predictions() {
  const { S, actif, cols, lancerModele, lancerPrevision, setPrep } = useApp();
  const [h, setH] = useState(3);
  const [cible, setCible] = useState("");
  if (!actif) return (<><Titre>Prédictions IA</Titre><VideDonnees /></>);
  const c = cible || cols.target || actif.columns[actif.columns.length - 1];
  const an = detecterAnomalies(actif, cols.numCols);
  const m = S.modele, p = S.prevision;
  const periodeEntr = cols.dateCol ? (() => { const s = serieMensuelle(actif, cols.dateCol, cols.numCols[0] ?? ""); return s.length ? `${s[0].x} → ${s[s.length - 1].x}` : "n/d"; })() : "n/d (pas de colonne date)";
  return (
    <>
      <Titre sous="Les modèles prédictifs sont des algorithmes statistiques exécutés localement. Le LLM (Groq) n'est jamais utilisé pour produire un chiffre de prévision.">Prédictions IA</Titre>
      <BarreFiltres />
      <div className="grille2">
        <section className="card">
          <h2><Ic n="tree" m />Régression / Classification</h2>
          <p className="muted">RandomForest (60 arbres), découpage 80/20, importance par permutation. Type détecté selon la cible.</p>
          <label htmlFor="cb">Variable cible</label><select id="cb" value={c} onChange={(e) => { setCible(e.target.value); setPrep({ target: e.target.value }); }}>{actif.columns.map((x) => <option key={x}>{x}</option>)}</select>
          <div className="row" style={{ marginTop: 10 }}><button className="primary" onClick={() => lancerModele(c)}>Entraîner le modèle</button></div>
          {S.erreurs.prediction && !p && <div className="alerte err">{S.erreurs.prediction}</div>}
        </section>
        <section className="card">
          <h2><Ic n="trend" m />Prévision de série temporelle</h2>
          <p className="muted">Lissage exponentiel double de Holt sur la série mensuelle de « {cols.target ?? "—"} ». Validation hors échantillon sur les dernières périodes.</p>
          <label htmlFor="hz">Horizon (mois)</label><select id="hz" value={h} onChange={(e) => setH(+e.target.value)}>{[1, 2, 3, 4, 6, 9, 12].map((x) => <option key={x}>{x}</option>)}</select>
          <div className="row" style={{ marginTop: 10 }}><button className="primary" onClick={() => lancerPrevision(h)}>Lancer la prévision</button></div>
          {S.erreurs.prediction && <div className="alerte err" role="alert">{S.erreurs.prediction}</div>}
        </section>
      </div>

      {p && (
        <section className="card">
          <h2>Résultat — prévision</h2>
          <LineChart titre="Prévision" series={[{ nom: "Réel", points: p.historique }, { nom: "Prévision", pointille: true, points: [p.historique[p.historique.length - 1], ...p.prevues.map((x) => ({ x: x.x, y: x.y }))], bande: p.intervalle ? p.prevues.map((x) => ({ x: x.x, bas: x.bas!, haut: x.haut! })) : undefined }]} />
          <dl className="def"><dt>Variable cible</dt><dd>{p.cible}</dd><dt>Horizon</dt><dd>{p.horizon} mois</dd><dt>Modèle</dt><dd>{p.modele}</dd><dt>Période d&apos;entraînement</dt><dd>{p.periodeEntrainement} ({p.nObservations} observations)</dd><dt>Métriques de validation</dt><dd>{Object.entries(p.metriques).map(([k, v]) => `${k} : ${v}`).join(" · ")}</dd></dl>
          <Tableau colonnes={["Période", "Prévision", "Borne basse (95 %)", "Borne haute (95 %)"]} lignes={p.prevues.map((x) => [x.x, x.y, x.bas ?? "non affiché", x.haut ?? "non affiché"])} />
          <h3>Limites</h3><ul>{p.limites.map((l) => <li key={l}>{l}</li>)}</ul>
        </section>
      )}
      {m && (
        <section className="card">
          <h2>Résultat — {String(m.metriques.Type).toLowerCase()}</h2>
          <dl className="def"><dt>Variable cible</dt><dd>{m.cible}</dd><dt>Modèle</dt><dd>RandomForest (60 arbres)</dd><dt>Période d&apos;entraînement</dt><dd>{periodeEntr} · {m.nTrain} lignes d&apos;entraînement, {m.nTest} de test</dd><dt>Métriques de validation</dt><dd>{Object.entries(m.metriques).map(([k, v]) => `${k} : ${v}`).join(" · ")}</dd></dl>
          <h3>Importance des variables (permutation)</h3><Bars items={m.importances.map((i) => ({ label: i.variable, valeur: i.importance }))} />
          <h3>Prédictions (aperçu)</h3><TableauDonnees t={m.predictions} max={15} />
          <h3>Limites</h3><ul><li>Entraîné sur un échantillon (max. 3 000 lignes) dans le navigateur : performances indicatives.</li><li>Importance par permutation ≠ causalité.</li><li>Pas d&apos;intervalle de prédiction pour ce modèle.</li></ul>
        </section>
      )}
      <section className="card">
        <h2><Ic n="alert" m />Détection d&apos;anomalies</h2>
        <p className="muted">Méthode IQR (1,5) sur chaque colonne numérique — {an.reduce((s, a) => s + a.nombre, 0)} valeurs atypiques.</p>
        {an.length ? <Tableau colonnes={["Colonne", "Nombre", "Seuil bas", "Seuil haut", "Exemples (ligne : valeur)"]} lignes={an.map((a) => [a.colonne, a.nombre, a.seuilBas, a.seuilHaut, a.exemples.map((e) => `${e.ligne} : ${e.valeur}`).join(" ; ")])} /> : <p>Aucune anomalie détectée.</p>}
      </section>
    </>
  );
}

// ---------------------------------------------------------------- Interprétation
export function Interpretation() {
  const { S, contexte, appelIA, setInterpretation, aller } = useApp();
  const [meta, setMeta] = useState<Meta>();
  const [att, setAtt] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [cible, setCible] = useState<"facteurs" | "prevision">("facteurs");
  if (!contexte) return (<><Titre>Interprétation</Titre><VideDonnees /></>);
  const dispo = cible === "facteurs" ? !!S.modele : !!S.prevision;
  const go = async () => {
    setAtt(true); setErr(null);
    try { const F = construireFaits(contexte, cible); const r = await appelIA("interpretation", F.faits, F.periode); setInterpretation(r.texte); setMeta(r.meta); } catch (e) { setErr((e as Error).message); } finally { setAtt(false); }
  };
  return (
    <>
      <Titre sous="L'IA explique les résultats déjà calculés : qualité, facteurs, limites, fiabilité.">Interprétation</Titre>
      <div className="card">
        <div className="row"><label className="inline">Résultat à interpréter <select value={cible} onChange={(e) => setCible(e.target.value as typeof cible)}><option value="facteurs">Modèle de régression / classification</option><option value="prevision">Prévision de série temporelle</option></select></label>
          <button className="primary" onClick={go} disabled={!dispo || att}>{att ? "L'IA rédige…" : <><Ic n="sparkles" m />Interpréter</>}</button></div>
        {!dispo && <div className="alerte warn">Aucun résultat disponible. <button className="lien" onClick={() => aller("predictions")}>Entraînez d&apos;abord un modèle →</button></div>}
        {err && <div className="alerte err" role="alert">{err}</div>}
      </div>
      {S.interpretation && <div className="card ia"><h2><Ic n="sparkles" m />Interprétation</h2><Md>{S.interpretation}</Md><MetaLigne m={meta} /></div>}
    </>
  );
}

// ---------------------------------------------------------------- Aide à la décision
const PRIO = { haute: "err", moyenne: "warn", basse: "neutre" } as const;
const TYPE_LIB = { constat: "Constat", risque: "Risque", action: "Action proposée" } as const;
function Carte({ d }: { d: Decision }) {
  const { majDecision } = useApp();
  const [edit, setEdit] = useState(false);
  const [titre, setTitre] = useState(d.titre);
  const [note, setNote] = useState(d.note ?? "");
  return (
    <article className={`card dec st-${d.statut}`}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="row" style={{ margin: 0 }}><Badge type={d.type === "risque" ? "warn" : d.type === "action" ? "ia" : "ok"}>{TYPE_LIB[d.type]}</Badge><Badge type={PRIO[d.priorite]}>Priorité {d.priorite}</Badge>{d.statut !== "proposee" && <Badge type={d.statut === "rejetee" ? "err" : "ok"}>{d.statut === "acceptee" ? "Acceptée" : d.statut === "modifiee" ? "Modifiée" : "Rejetée"}</Badge>}</div>
      </div>
      {edit ? <input type="text" value={titre} onChange={(e) => setTitre(e.target.value)} aria-label="Titre" /> : <h3 style={{ margin: "8px 0 4px" }}>{d.titre}</h3>}
      <p><b>Justification (données) :</b> {d.justification}</p>
      <p className="muted"><b>Incertitude :</b> {d.incertitude}</p>
      {edit && <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Votre commentaire ou ajustement…" aria-label="Commentaire" />}
      {!edit && d.note && <p className="note"><Ic n="note" m />{d.note}</p>}
      <div className="row">
        {edit ? (<><button className="primary" onClick={() => { majDecision(d.id, { titre, note, statut: "modifiee" }); setEdit(false); }}>Enregistrer</button><button onClick={() => setEdit(false)}>Annuler</button></>) : (<>
          <button onClick={() => majDecision(d.id, { statut: "acceptee" })} disabled={d.statut === "acceptee"}><Ic n="check" m />Accepter</button><button onClick={() => setEdit(true)}><Ic n="pencil" m />Modifier</button><button className="danger" onClick={() => majDecision(d.id, { statut: "rejetee" })} disabled={d.statut === "rejetee"}><Ic n="x" m />Rejeter</button>
          {d.statut !== "proposee" && <button className="lien" onClick={() => majDecision(d.id, { statut: "proposee" })}>Remettre en attente</button>}</>)}
      </div>
    </article>
  );
}
export function Decision() {
  const { S, contexte, genererDecisions } = useApp();
  if (!contexte) return (<><Titre>Aide à la décision</Titre><VideDonnees /></>);
  const ordre = { haute: 0, moyenne: 1, basse: 2 };
  const liste = [...S.decisions].sort((a, b) => ordre[a.priorite] - ordre[b.priorite]);
  return (
    <>
      <Titre sous="Constats, risques et actions déduits de vos données. Vous acceptez, modifiez ou rejetez chaque recommandation." actions={<button className="primary" onClick={genererDecisions}>⟳ Générer / actualiser les propositions</button>}>Aide à la décision</Titre>
      <BarreFiltres />
      {!liste.length ? <div className="alerte">Aucune proposition pour l&apos;instant. Cliquez sur « Générer » : les règles s&apos;appuient sur les tendances, la concentration, la qualité, les anomalies et la prévision éventuelle.</div> : liste.map((d) => <Carte key={d.id + d.titre} d={d} />)}
    </>
  );
}
