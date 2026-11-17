"use client";
import { useEffect, useMemo, useState } from "react";
import { colType, type Action } from "@/lib/data";
import { proposerDecisions } from "@/lib/facts";
import { statutEtape, useApp, type EtapeId, type Vue } from "@/lib/store";
import { detecterAnomalies, grouper, rapportQualite, serieMensuelle, variationPct, r1 } from "@/lib/stats";
import { profil } from "@/lib/data";
import { Donut, LineChart } from "@/components/charts";
import { Badge, BarreFiltres, Modal, Tableau, TableauDonnees, Titre, VideDonnees, Vide } from "./Common";

const ETAPES: { id: EtapeId; lib: string; ico: string; vue: Vue }[] = [
  { id: "collecte", lib: "Collecte", ico: "🗄️", vue: "collecte" },
  { id: "nettoyage", lib: "Nettoyage", ico: "🧹", vue: "qualite" },
  { id: "preparation", lib: "Préparation", ico: "🧩", vue: "preparation" },
  { id: "analyse", lib: "Analyse", ico: "📊", vue: "statistiques" },
  { id: "prediction", lib: "Prédiction", ico: "🔮", vue: "predictions" },
  { id: "decision", lib: "Décision", ico: "🎯", vue: "decision" },
];
const LIB_STATUT = { non_commencee: "Non commencée", en_cours: "En cours", terminee: "Terminée", erreur: "Erreur" } as const;

export function Stepper() {
  const { S, aller } = useApp();
  return (
    <div className="stepper card" role="list" aria-label="Processus analytique">
      {ETAPES.map((e, i) => {
        const st = statutEtape(S, e.id);
        return (
          <div className="step-w" role="listitem" key={e.id}>
            <button className={`step st-${st}`} onClick={() => aller(e.vue)} title={S.erreurs[e.id] ?? LIB_STATUT[st]}>
              <span className="step-ico" aria-hidden>{e.ico}{st === "terminee" && <b className="coche">✓</b>}{st === "erreur" && <b className="coche rouge">!</b>}</span>
              <span className="step-lib">{e.lib}</span><small>{LIB_STATUT[st]}</small>
            </button>
            {i < ETAPES.length - 1 && <span className="step-sep" aria-hidden>›</span>}
          </div>
        );
      })}
    </div>
  );
}

type Kpi = { id: string; titre: string; valeur: string; sous: string; ico: string; ton: "ok" | "warn" | "neutre" | "ia"; detail: { provenance: string; periode: string; methode: string; extra?: React.ReactNode } };

export function Dashboard() {
  const { S, base, actif, cols, contexte, aller, aller: go } = useApp();
  const [kpi, setKpi] = useState<Kpi | null>(null);
  const q = useMemo(() => (base ? rapportQualite(base) : null), [base]);
  const an = useMemo(() => (actif ? detecterAnomalies(actif, cols.numCols) : []), [actif, cols.numCols]);
  const serie = useMemo(() => (actif && cols.dateCol && cols.target ? serieMensuelle(actif, cols.dateCol, cols.target) : []), [actif, cols]);
  const dec = useMemo(() => (contexte ? proposerDecisions(contexte) : []), [contexte]);
  if (!base || !actif || !q) return (<><Titre sous="Synthèse des données et analyses de votre projet.">Bonjour 👋</Titre><Stepper /><VideDonnees /></>);

  const periode = serie.length ? `${serie[0].x} → ${serie[serie.length - 1].x}` : "période non déterminée (pas de colonne date)";
  const dim = cols.regionCol ?? cols.produitCol ?? cols.catCols[0] ?? null;
  const groupes = dim && cols.target ? grouper(actif, dim, cols.target) : [];
  const top = groupes.slice(0, 4), autres = groupes.slice(4).reduce((s, g) => s + g.somme, 0);
  const donut = [...top.map((g) => ({ label: g.cle, valeur: g.somme })), ...(autres > 0 ? [{ label: "Autres", valeur: autres }] : [])];
  const nImports = S.imports.filter((i) => i.statut === "ok").length;
  const modValides = (S.modele ? (typeof S.modele.metriques["R²"] === "number" ? (S.modele.metriques["R²"] as number) >= 0.5 : (S.modele.metriques["Exactitude (accuracy)"] as number) >= 0.7) : false) ? 1 : 0;
  const prevValide = S.prevision && typeof S.prevision.metriques["MAPE % (validation)"] === "number" && (S.prevision.metriques["MAPE % (validation)"] as number) <= 20 ? 1 : 0;
  const nMod = (S.modele ? 1 : 0) + (S.prevision ? 1 : 0);
  const nAn = an.reduce((s, a) => s + a.nombre, 0);
  const tendance = variationPct(serie);

  const kpis: Kpi[] = [
    { id: "jeux", titre: "Jeux de données importés", valeur: String(nImports), sous: S.fichier ? S.fichier.nom : "", ico: "🗄️", ton: "neutre",
      detail: { provenance: "Journal d'import du projet (fichiers acceptés après validation).", periode: S.fichier ? `Importé le ${new Date(S.fichier.importeLe).toLocaleString("fr-FR")}` : "—", methode: "Nombre d'imports réussis enregistrés dans ce projet.", extra: <Tableau colonnes={["Date", "Fichier", "Statut", "Lignes"]} lignes={S.imports.map((i) => [new Date(i.date).toLocaleString("fr-FR"), i.nom, i.statut, i.lignes])} /> } },
    { id: "enr", titre: "Enregistrements disponibles", valeur: actif.rows.length.toLocaleString("fr-FR"), sous: actif.rows.length !== base.rows.length ? `sur ${base.rows.length} (filtres actifs)` : `${base.columns.length} colonnes`, ico: "🧾", ton: "neutre",
      detail: { provenance: `Fichier « ${S.fichier?.nom} »${S.propre ? " après nettoyage validé" : " (données brutes)"}.`, periode, methode: "Nombre de lignes du jeu de données après application des filtres globaux." } },
    { id: "qual", titre: "Qualité des données", valeur: `${q.score} %`, sous: q.score >= 90 ? "Bonne qualité" : q.score >= 70 ? "À améliorer" : "Qualité insuffisante", ico: "🛡️", ton: q.score >= 90 ? "ok" : "warn",
      detail: { provenance: "Contrôle automatique des colonnes du jeu de données courant.", periode, methode: q.methode, extra: <Tableau colonnes={["Type", "Colonne", "Détail", "Gravité"]} lignes={q.problemes.map((p) => [p.type, p.colonne ?? "—", p.detail, p.gravite])} /> } },
    { id: "mod", titre: "Modèles prédictifs validés", valeur: `${modValides + prevValide}`, sous: nMod ? `${nMod} modèle(s) entraîné(s)` : "Aucun modèle entraîné", ico: "🧠", ton: "ia",
      detail: { provenance: "Modèles entraînés localement dans le navigateur (RandomForest, Holt).", periode: S.prevision?.periodeEntrainement ?? "—", methode: "Validé = régression R² ≥ 0,5 ou classification exactitude ≥ 0,7 ; prévision MAPE de validation ≤ 20 %. Les seuils sont indicatifs.", extra: <Tableau colonnes={["Modèle", "Métriques"]} lignes={[...(S.modele ? [["RandomForest — " + S.modele.cible, Object.entries(S.modele.metriques).map(([k, v]) => `${k}: ${v}`).join(" · ")]] : []), ...(S.prevision ? [[S.prevision.modele, Object.entries(S.prevision.metriques).map(([k, v]) => `${k}: ${v}`).join(" · ")]] : [])]} /> } },
    { id: "ana", titre: "Dernière analyse réalisée", valeur: S.analyseLe ? new Date(S.analyseLe).toLocaleDateString("fr-FR") : "Aucune", sous: S.analyseLe ? new Date(S.analyseLe).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "Lancez une analyse", ico: "🕒", ton: "neutre",
      detail: { provenance: "Date de la dernière analyse statistique ou IA lancée dans ce projet.", periode, methode: "Horodatage enregistré lors de « Lancer l'analyse » ou d'une analyse demandée à l'assistant." } },
    { id: "ano", titre: "Anomalies détectées", valeur: String(nAn), sous: nAn ? `${an.length} colonne(s) concernée(s)` : "Aucune valeur atypique", ico: "⚠️", ton: nAn ? "warn" : "ok",
      detail: { provenance: "Détection sur les colonnes numériques du jeu filtré.", periode, methode: "Règle IQR : valeur < Q1 − 1,5×IQR ou > Q3 + 1,5×IQR. Une valeur atypique n'est pas forcément une erreur.", extra: <Tableau colonnes={["Colonne", "Nombre", "Seuil bas", "Seuil haut", "Exemples (ligne : valeur)"]} lignes={an.map((a) => [a.colonne, a.nombre, a.seuilBas, a.seuilHaut, a.exemples.map((e) => `${e.ligne} : ${e.valeur}`).join(" ; ")])} /> } },
  ];
  const constats = dec.filter((d) => d.type === "constat").slice(0, 3), risques = dec.filter((d) => d.type === "risque").slice(0, 3);
  const recos = (S.decisions.length ? S.decisions.filter((d) => d.type === "action" && d.statut !== "rejetee") : dec.filter((d) => d.type === "action")).slice(0, 3);

  return (
    <>
      <Titre sous={<>Projet : {S.fichier?.nom} · {periode}</>}>Tableau de bord</Titre>
      <BarreFiltres />
      <div className="kpis">
        {kpis.map((k) => (
          <button key={k.id} className="kpi card" onClick={() => setKpi(k)} aria-label={`${k.titre} : ${k.valeur}. Voir le détail`}>
            <span className={`kpi-ico t-${k.ton}`} aria-hidden>{k.ico}</span>
            <span className="kpi-t">{k.titre}</span><b className="kpi-v">{k.valeur}</b><small className={`s-${k.ton}`}>{k.sous}</small>
          </button>
        ))}
      </div>
      <Stepper />
      <div className="grille2">
        <section className="card">
          <h2>Évolution — {cols.target ?? "variable cible"}</h2>
          {serie.length > 1 ? (
            <LineChart titre={`Évolution de ${cols.target}`} series={[{ nom: "Réel", points: serie }, ...(S.prevision ? [{ nom: "Prévision", pointille: true, points: [serie[serie.length - 1], ...S.prevision.prevues.map((p) => ({ x: p.x, y: p.y }))], bande: S.prevision.intervalle ? S.prevision.prevues.map((p) => ({ x: p.x, bas: p.bas!, haut: p.haut! })) : undefined }] : [])]} />
          ) : <Vide titre="Série temporelle indisponible" texte="Une colonne de date (mois) et une variable numérique sont nécessaires. Vérifiez l'étape Préparation." action={<button onClick={() => go("preparation")}>Aller à la préparation</button>} />}
          {S.prevision ? <p className="muted">Prévision : {S.prevision.modele} — {S.prevision.limites[0]}</p> : serie.length > 1 && <p className="muted">Pas de prévision calculée. <button className="lien" onClick={() => go("predictions")}>Lancer une prévision</button>{tendance !== null && <> · Tendance récente : {tendance > 0 ? "+" : ""}{tendance} %</>}</p>}
        </section>
        <section className="card">
          <h2>Répartition{dim ? ` par ${dim}` : ""}</h2>
          {donut.length ? <Donut items={donut} centre={Math.round(groupes.reduce((s, g) => s + g.somme, 0)).toLocaleString("fr-FR")} sous={cols.target ?? ""} /> : <Vide titre="Aucune catégorie exploitable" texte="Aucune colonne catégorielle n'a été détectée." />}
        </section>
      </div>
      <div className="grille3">
        <Panneau titre="Principaux constats" ton="ok" items={constats.map((d) => d.titre + " — " + d.justification)} vide="Aucun constat calculé (données insuffisantes)." />
        <Panneau titre="Risques détectés" ton="warn" items={risques.map((d) => d.titre + " — " + d.justification)} vide="Aucun risque détecté par les règles actuelles." />
        <Panneau titre="Recommandations" ton="ia" items={recos.map((d) => d.titre)} vide="Aucune action proposée." action={<button className="lien" onClick={() => aller("decision")}>Ouvrir l&apos;aide à la décision →</button>} />
      </div>
      {kpi && (
        <Modal titre={kpi.titre} onClose={() => setKpi(null)}>
          <p className="kpi-grand">{kpi.valeur}</p>
          <dl className="def"><dt>Provenance</dt><dd>{kpi.detail.provenance}</dd><dt>Période de référence</dt><dd>{kpi.detail.periode}</dd><dt>Méthode de calcul</dt><dd>{kpi.detail.methode}</dd></dl>
          {kpi.detail.extra}
        </Modal>
      )}
    </>
  );
}
function Panneau({ titre, ton, items, vide, action }: { titre: string; ton: "ok" | "warn" | "ia"; items: string[]; vide: string; action?: React.ReactNode }) {
  return (
    <section className={`card pan pan-${ton}`}><h2>{titre}</h2>
      {items.length ? <ul>{items.map((t, i) => <li key={i}>{t}</li>)}</ul> : <p className="muted">{vide}</p>}{action}
    </section>
  );
}

// ---------------------------------------------------------------- Collecte
export function Collecte() {
  const { S, base, importer, chargerDemo } = useApp();
  const [survol, setSurvol] = useState(false);
  const t = S.brut;
  return (
    <>
      <Titre sous="Importez vos fichiers CSV, Excel (.xlsx) ou JSON. Ils restent dans votre navigateur.">Collecte des données</Titre>
      <div className={`depot card ${survol ? "survol" : ""}`} onDragOver={(e) => { e.preventDefault(); setSurvol(true); }} onDragLeave={() => setSurvol(false)} onDrop={(e) => { e.preventDefault(); setSurvol(false); const f = e.dataTransfer.files[0]; if (f) importer(f); }}>
        <div className="vide-ico" aria-hidden>⬆️</div>
        <p><b>Glissez un fichier ici</b> ou</p>
        <div className="row" style={{ justifyContent: "center" }}>
          <label className="btn primary">Choisir un fichier<input type="file" accept=".csv,.xlsx,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importer(f); e.target.value = ""; }} /></label>
          <button onClick={chargerDemo}>Charger le jeu de démonstration</button>
        </div>
        <p className="muted">Maximum 15 Mo · 200 000 lignes · 200 colonnes. Le jeu de démonstration est un exemple fictif, signalé comme tel.</p>
      </div>
      {S.erreurs.collecte && <div className="alerte err" role="alert">Import refusé : {S.erreurs.collecte}</div>}
      {S.fichier?.nom.includes("démonstration") && <div className="alerte warn">Ce projet utilise le jeu de <b>démonstration (données fictives)</b> — les résultats ne reflètent pas une activité réelle.</div>}
      {t && base && (
        <>
          <h2>Aperçu et colonnes détectées</h2>
          <p className="muted">{S.fichier?.nom} · {t.rows.length.toLocaleString("fr-FR")} lignes × {t.columns.length} colonnes · {(S.fichier!.taille / 1024).toFixed(1)} Ko</p>
          <Tableau colonnes={["Colonne", "Type détecté", "Manquantes", "Valeurs uniques"]} lignes={profil(t).map((p) => [p.colonne, p.type, p.manquantes, p.uniques])} />
          <h3>Aperçu des premières lignes</h3>
          <TableauDonnees t={t} max={20} />
        </>
      )}
      {S.imports.length > 0 && (<><h2>Suivi des imports</h2><Tableau colonnes={["Date", "Fichier", "Format", "Taille", "Lignes", "Statut", "Détail"]} lignes={S.imports.map((i) => [new Date(i.date).toLocaleString("fr-FR"), i.nom, i.format, `${(i.taille / 1024).toFixed(1)} Ko`, i.lignes, i.statut === "ok" ? "✓ OK" : "✗ Erreur", i.detail])} /></>)}
    </>
  );
}

// ---------------------------------------------------------------- Qualité & nettoyage
export function Qualite() {
  const { S, base, appliquerCorrections, marquerRevu, setPropositions, appelIA, jalonner } = useApp();
  const [coche, setCoche] = useState<Set<string>>(new Set());
  const [ia, setIa] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const q = useMemo(() => (base ? rapportQualite(base) : null), [base]);
  const dejaJalon = S.jalons.nettoyage;
  useEffect(() => { if (q && base && !dejaJalon) jalonner("nettoyage", "en_cours"); }, [q, base, dejaJalon, jalonner]);
  if (!base || !q) return (<><Titre>Qualité et nettoyage</Titre><VideDonnees /></>);
  const toutes: Action[] = [...q.problemes.flatMap((p) => (p.correction ? [p.correction] : [])), ...(S.propositions ?? [])];
  const choisies = toutes.filter((a) => coche.has(a.id));
  const basculer = (id: string) => setCoche((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const demanderIA = async () => {
    setIa(true); setErr(null);
    try {
      const { contexte } = await import("@/lib/data");
      const r = await appelIA("nettoyage", { apercu_colonnes: contexte(base, 0), problemes_detectes: q.problemes.map((p) => ({ type: p.type, colonne: p.colonne, nombre: p.nombre })) }, "jeu complet");
      const m = r.texte.match(/\{[\s\S]*\}/); if (!m) throw new Error("Réponse de l'IA illisible.");
      const TYPES = ["supprimer_doublons", "supprimer_colonne", "imputer_mediane", "imputer_mode", "supprimer_lignes_vides", "convertir_numerique", "convertir_date", "normaliser_texte"];
      const acts = (JSON.parse(m[0]).actions as Action[]).filter((a) => TYPES.includes(a.type) && (a.colonne === null || base.columns.includes(a.colonne))).map((a, i) => ({ ...a, id: `ia_${i}_${a.type}_${a.colonne}` }));
      setPropositions(acts);
    } catch (e) { setErr((e as Error).message); } finally { setIa(false); }
  };
  const grav = { haute: "err", moyenne: "warn", basse: "neutre" } as const;
  return (
    <>
      <Titre sous="Examinez le rapport avant toute transformation : rien n'est modifié sans votre approbation." actions={<Badge type={q.score >= 90 ? "ok" : "warn"}>Score {q.score} / 100</Badge>}>Qualité et nettoyage</Titre>
      <div className="metrics">
        <div className="metric">Cellules<b>{q.cellules.toLocaleString("fr-FR")}</b></div>
        <div className="metric">Manquantes<b>{q.manquantes}</b></div>
        <div className="metric">Doublons<b>{q.doublons}</b></div>
        <div className="metric">Problèmes relevés<b>{q.problemes.length}</b></div>
      </div>
      <p className="muted">Méthode : {q.methode}</p>
      {q.problemes.length === 0 ? <div className="alerte ok">Aucun problème détecté. <button className="lien" onClick={marquerRevu}>Marquer l&apos;étape comme revue</button></div> : (
        <div className="card">
          <h2>Rapport qualité</h2>
          {q.problemes.map((p) => (
            <label key={p.id} className="check" style={{ fontWeight: 400 }}>
              {p.correction ? <input type="checkbox" checked={coche.has(p.correction.id)} onChange={() => basculer(p.correction!.id)} aria-label={`Approuver : ${p.correction.titre}`} /> : <span style={{ width: 16 }} />}
              <span><Badge type={grav[p.gravite]}>{p.gravite}</Badge> <b>{p.type}</b>{p.colonne && <> · {p.colonne}</>} — {p.detail}{p.correction && <div className="muted">Correction proposée : {p.correction.titre} — {p.correction.description}</div>}</span>
            </label>
          ))}
        </div>
      )}
      {(S.propositions?.length ?? 0) > 0 && (
        <div className="card"><h2>Propositions complémentaires de l&apos;IA</h2><p className="muted">Générées à partir du rapport qualité (agrégats uniquement). À vous de valider.</p>
          {S.propositions!.map((a) => <label key={a.id} className="check" style={{ fontWeight: 400 }}><input type="checkbox" checked={coche.has(a.id)} onChange={() => basculer(a.id)} /><span><b>{a.titre}</b> — {a.description}</span></label>)}
        </div>
      )}
      {err && <div className="alerte err" role="alert">{err}</div>}
      <div className="row">
        <button className="primary" disabled={!choisies.length} onClick={() => { appliquerCorrections(choisies); setCoche(new Set()); setPropositions(null); }}>✅ Appliquer {choisies.length} correction(s) approuvée(s)</button>
        <button onClick={demanderIA} disabled={ia}>{ia ? "L'IA examine…" : "✦ Propositions de l'IA"}</button>
        <button onClick={marquerRevu}>Marquer comme revu sans correction</button>
      </div>
      {S.journal.length > 0 && (<><h2>Journal des transformations</h2><ul>{S.journal.map((j, i) => <li key={i}>{j}</li>)}</ul></>)}
    </>
  );
}

// ---------------------------------------------------------------- Préparation
export function Preparation() {
  const { S, base, cols, setPrep } = useApp();
  if (!base) return (<><Titre>Préparation des données</Titre><VideDonnees /></>);
  const p = S.prep;
  const serie = cols.dateCol && cols.target ? serieMensuelle(base, cols.dateCol, cols.target) : [];
  const dateOk = base.columns.filter((c) => colType(base, c) !== "number");
  const numeriques = base.columns.filter((c) => colType(base, c) === "number");
  const feats = base.columns.filter((c) => c !== cols.target);
  return (
    <>
      <Titre sous="Définissez la colonne de temps, la variable cible et les variables explicatives utilisées par les analyses et modèles.">Préparation des données</Titre>
      <div className="card">
        <div className="grille2">
          <div><label htmlFor="dc">Colonne de date / période</label>
            <select id="dc" value={cols.dateCol ?? ""} onChange={(e) => setPrep({ dateCol: e.target.value || null })}><option value="">(aucune)</option>{dateOk.map((c) => <option key={c}>{c}</option>)}</select>
            <p className="muted">Formats reconnus : AAAA-MM, AAAA-MM-JJ, JJ/MM/AAAA. Agrégation mensuelle (somme).</p></div>
          <div><label htmlFor="tg">Variable cible (à analyser / prédire)</label>
            <select id="tg" value={cols.target ?? ""} onChange={(e) => setPrep({ target: e.target.value || null })}><option value="">(aucune)</option>{numeriques.map((c) => <option key={c}>{c}</option>)}</select>
            <p className="muted">Détectée automatiquement, modifiable.</p></div>
        </div>
        <label>Variables explicatives du modèle de régression / classification</label>
        <div className="row">{feats.map((c) => <label key={c} className="inline"><input type="checkbox" checked={p.features.includes(c)} onChange={(e) => setPrep({ features: e.target.checked ? [...p.features, c] : p.features.filter((f) => f !== c) })} />{c}</label>)}</div>
        <div className="row"><button className="primary" onClick={() => setPrep({ confirmee: true })} disabled={!cols.target}>✅ Confirmer la préparation</button>{p.confirmee && <Badge type="ok">Préparation confirmée</Badge>}{!cols.dateCol && <Badge type="warn">Sans date : pas de série temporelle ni de prévision</Badge>}</div>
      </div>
      {serie.length > 0 && (<><h2>Série mensuelle obtenue</h2><p className="muted">{serie.length} périodes · {serie[0].x} → {serie[serie.length - 1].x} · variation récente {variationPct(serie) ?? "n/d"} % · moyenne {r1(serie.reduce((s, x) => s + x.y, 0) / serie.length)}</p><Tableau colonnes={["Période", cols.target ?? ""]} lignes={serie.map((s) => [s.x, s.y])} max={36} /></>)}
    </>
  );
}
