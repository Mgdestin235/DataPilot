"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Ic } from "./Icon";
import { exportExcel, exportPptx } from "@/lib/files";
import { construireFaits, proposerDecisions } from "@/lib/facts";
import { useApp, type Meta } from "@/lib/store";
import { decrire, detecterAnomalies, grouper, rapportQualite, serieMensuelle, variationPct } from "@/lib/stats";
import { Donut, LineChart, graphiqueEnPng } from "./charts";
import { Badge, Md, Tableau, Titre, VideDonnees } from "./Common";

// ---------------------------------------------------------------- Rapports
export function Rapports() {
  const { S, base, actif, cols, contexte, appelIA, projet } = useApp();
  const [sec, setSec] = useState({ synthese: true, kpi: true, stats: true, graph: true, prevision: true, risques: true, reco: true });
  const [synth, setSynth] = useState<string | null>(null);
  const [meta, setMeta] = useState<Meta>();
  const [att, setAtt] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [titre, setTitre] = useState("");
  const refEvol = useRef<HTMLDivElement>(null);
  const refDonut = useRef<HTMLDivElement>(null);
  const q = useMemo(() => (base ? rapportQualite(base) : null), [base]);
  const dec = useMemo(() => (contexte ? (S.decisions.length ? S.decisions : proposerDecisions(contexte)) : []), [contexte, S.decisions]);
  const serie = useMemo(() => (actif && cols.dateCol && cols.target ? serieMensuelle(actif, cols.dateCol, cols.target) : []), [actif, cols]);
  if (!base || !actif || !contexte || !q) return (<><Titre>Rapports et exports</Titre><VideDonnees /></>);

  const dim = cols.regionCol ?? cols.produitCol ?? cols.catCols[0] ?? null;
  const groupes = dim && cols.target ? grouper(actif, dim, cols.target) : [];
  const stats = cols.numCols.slice(0, 8).map((c) => decrire(actif, c));
  const risques = dec.filter((d) => d.type === "risque" && d.statut !== "rejetee"), recos = dec.filter((d) => d.type === "action" && d.statut !== "rejetee");
  const nomRapport = titre || `Rapport — ${projet.nom}`;
  const synthDet = [`Jeu de données : ${actif.rows.length} lignes (${S.fichier?.nom}). Qualité : ${q.score}/100.`, serie.length ? `${cols.target} : variation récente ${variationPct(serie) ?? "n/d"} % (3 derniers mois vs 3 précédents).` : "", ...dec.filter((d) => d.type === "constat").map((d) => `${d.titre}.`)].filter(Boolean).join(" ");

  const rediger = async () => {
    setAtt(true); setErr(null);
    try { const F = construireFaits(contexte, "decisions"); F.faits.decisions_proposees = dec.map((d) => ({ titre: d.titre, priorite: d.priorite, statut: d.statut })); const r = await appelIA("rapport", F.faits, F.periode); setSynth(r.texte); setMeta(r.meta); } catch (e) { setErr((e as Error).message); } finally { setAtt(false); }
  };
  const aff = <K extends keyof typeof sec>(k: K, lib: string) => <label className="inline"><input type="checkbox" checked={sec[k]} onChange={(e) => setSec({ ...sec, [k]: e.target.checked })} />{lib}</label>;
  const texteSynth = synth ?? synthDet;

  const pdf = async () => {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const W = 210, M = 15, L = W - 2 * M; let y = M;
    const saut = (h: number) => { if (y + h > 285) { doc.addPage(); y = M; } };
    const h1 = (t: string) => { saut(14); y += 3; doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.setTextColor(30, 64, 175); doc.text(t, M, y); y += 7; doc.setTextColor(30, 30, 30); };
    const p = (t: string, taille = 10, gras = false) => { doc.setFont("helvetica", gras ? "bold" : "normal"); doc.setFontSize(taille); for (const l of doc.splitTextToSize(t.replace(/\*\*/g, ""), L)) { saut(5); doc.text(l, M, y); y += 4.8; } y += 1; };
    const tab = (cols_: string[], rows: (string | number)[][]) => {
      const cw = L / cols_.length; doc.setFontSize(8);
      saut(8); doc.setFont("helvetica", "bold"); cols_.forEach((c, i) => doc.text(String(c).slice(0, 18), M + i * cw, y)); y += 5; doc.setFont("helvetica", "normal");
      rows.slice(0, 25).forEach((r) => { saut(5); r.forEach((v, i) => doc.text(String(v).slice(0, 18), M + i * cw, y)); y += 4.5; }); y += 3;
    };
    doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.setTextColor(30, 64, 175); doc.text(nomRapport, M, y + 6); y += 14;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(100, 100, 100); doc.text(`DataPilot IA — ${new Date().toLocaleDateString("fr-FR")} — Période : ${serie.length ? `${serie[0].x} → ${serie[serie.length - 1].x}` : "n/d"}`, M, y); y += 8; doc.setTextColor(30, 30, 30);
    if (sec.synthese) { h1("Synthèse exécutive"); p(texteSynth); p(synth ? `Rédigée avec ${meta?.modele ?? "l'IA"} à partir de résultats calculés par la plateforme.` : "Synthèse factuelle générée à partir des calculs (sans IA).", 8); }
    if (sec.kpi) { h1("Indicateurs clés"); tab(["Indicateur", "Valeur"], [["Enregistrements", actif.rows.length], ["Colonnes", actif.columns.length], ["Qualité des données", `${q.score} / 100`], ["Valeurs manquantes", q.manquantes], ["Doublons", q.doublons], ["Anomalies (IQR)", detecterAnomalies(actif, cols.numCols).reduce((s, a) => s + a.nombre, 0)]]); }
    if (sec.graph) {
      h1("Graphiques");
      for (const ref of [refEvol, refDonut]) { if (ref.current) { const img = await graphiqueEnPng(ref.current); if (img) { saut(75); doc.addImage(img, "PNG", M, y, 130, ref === refEvol ? 70 : 60); y += ref === refEvol ? 74 : 64; } } }
    }
    if (sec.stats) { h1("Statistiques descriptives"); tab(["Colonne", "Moyenne", "Écart-type", "Min", "Médiane", "Max"], stats.map((d) => [d.colonne, d.moyenne, d.ecartType, d.min, d.mediane, d.max])); if (groupes.length) { p(`${cols.target} par ${dim}`, 10, true); tab([dim!, "Somme", "Moyenne", "Part %"], groupes.map((g) => [g.cle, g.somme, g.moyenne, g.part])); } }
    if (sec.prevision) { h1("Prévision"); if (S.prevision) { const pv = S.prevision; p(`${pv.modele}. Période d'entraînement : ${pv.periodeEntrainement} (${pv.nObservations} obs.). Validation : ${Object.entries(pv.metriques).map(([k, v]) => `${k} ${v}`).join(", ")}.`); tab(["Période", "Prévision", "Bas 95 %", "Haut 95 %"], pv.prevues.map((x) => [x.x, x.y, x.bas ?? "n/a", x.haut ?? "n/a"])); p("Limites : " + pv.limites.join(" "), 9); } else p("Aucune prévision calculée dans ce projet."); if (S.modele) p(`Modèle ${String(S.modele.metriques.Type)} (cible ${S.modele.cible}) : ${Object.entries(S.modele.metriques).map(([k, v]) => `${k} ${v}`).join(", ")}.`); }
    if (sec.risques) { h1("Risques détectés"); risques.length ? risques.forEach((d) => { p(`• [${d.priorite}] ${d.titre} — ${d.justification}`); }) : p("Aucun risque détecté."); }
    if (sec.reco) { h1("Recommandations"); recos.length ? recos.forEach((d) => p(`• [${d.priorite}] ${d.titre} (${d.statut})${d.note ? ` — ${d.note}` : ""}\n  ${d.justification} Incertitude : ${d.incertitude}`)) : p("Aucune recommandation."); }
    doc.save("datapilot-rapport.pdf");
  };
  const excel = () => exportExcel(actif, S.journal, S.modele?.predictions ?? null, [
    { nom: "Statistiques", t: { columns: ["Colonne", "n", "Moyenne", "Ecart-type", "Min", "Q25", "Mediane", "Q75", "Max"], rows: stats.map((d) => ({ Colonne: d.colonne, n: d.n, Moyenne: d.moyenne, "Ecart-type": d.ecartType, Min: d.min, Q25: d.q25, Mediane: d.mediane, Q75: d.q75, Max: d.max })) } },
    ...(S.prevision ? [{ nom: "Prevision", t: { columns: ["Periode", "Prevision", "Bas95", "Haut95"], rows: S.prevision.prevues.map((x) => ({ Periode: x.x, Prevision: x.y, Bas95: x.bas, Haut95: x.haut })) } }] : []),
    { nom: "Decisions", t: { columns: ["Type", "Titre", "Priorite", "Statut", "Justification", "Incertitude", "Note"], rows: dec.map((d) => ({ Type: d.type, Titre: d.titre, Priorite: d.priorite, Statut: d.statut, Justification: d.justification, Incertitude: d.incertitude, Note: d.note ?? null })) } },
  ]);

  return (
    <>
      <Titre sous="Rapport professionnel : synthèse, indicateurs, graphiques, prévisions, risques et recommandations." actions={<><button className="primary" onClick={pdf}><Ic n="download" m />PDF</button><button onClick={excel}><Ic n="download" m />Excel</button><button onClick={() => exportPptx(nomRapport, S.objectif, texteSynth, S.interpretation, S.modele)}><Ic n="download" m />PowerPoint</button></>}>Rapports et exports</Titre>
      <div className="card">
        <label htmlFor="tr">Titre du rapport</label><input id="tr" type="text" value={titre} onChange={(e) => setTitre(e.target.value)} placeholder={`Rapport — ${projet.nom}`} />
        <div className="row" style={{ marginTop: 10 }}>{aff("synthese", "Synthèse")}{aff("kpi", "Indicateurs")}{aff("graph", "Graphiques")}{aff("stats", "Statistiques")}{aff("prevision", "Prévisions")}{aff("risques", "Risques")}{aff("reco", "Recommandations")}</div>
      </div>
      <article className="card rapport">
        <h2>{nomRapport}</h2>
        {sec.synthese && (<><h3>Synthèse exécutive</h3><Md>{texteSynth}</Md><div className="row"><button onClick={rediger} disabled={att}>{att ? "L'IA rédige…" : <><Ic n="sparkles" m />Rédiger la synthèse avec l'IA</>}</button>{synth && <button className="lien" onClick={() => setSynth(null)}>Revenir à la synthèse factuelle</button>}</div>{err && <div className="alerte err" role="alert">{err}</div>}{synth && meta && <p className="muted">Rédigée par {meta.modele} à partir de résultats calculés.</p>}</>)}
        {sec.kpi && (<><h3>Indicateurs clés</h3><Tableau colonnes={["Indicateur", "Valeur"]} lignes={[["Enregistrements", actif.rows.length], ["Qualité", `${q.score} / 100`], ["Valeurs manquantes", q.manquantes], ["Doublons", q.doublons]]} /></>)}
        <div style={{ display: sec.graph ? "block" : "none" }}><h3>Graphiques</h3>
          <div ref={refEvol}>{serie.length > 1 ? <LineChart titre="Évolution" series={[{ nom: cols.target ?? "", points: serie }, ...(S.prevision ? [{ nom: "Prévision", pointille: true, points: [serie[serie.length - 1], ...S.prevision.prevues.map((p) => ({ x: p.x, y: p.y }))] }] : [])]} /> : null}</div>
          <div ref={refDonut}>{groupes.length ? <Donut items={groupes.map((g) => ({ label: g.cle, valeur: g.somme }))} centre={Math.round(groupes.reduce((s, g) => s + g.somme, 0)).toLocaleString("fr-FR")} sous={cols.target ?? ""} /> : null}</div>
        </div>
        {sec.stats && (<><h3>Statistiques</h3><Tableau colonnes={["Colonne", "Moyenne", "Écart-type", "Min", "Médiane", "Max"]} lignes={stats.map((d) => [d.colonne, d.moyenne, d.ecartType, d.min, d.mediane, d.max])} /></>)}
        {sec.prevision && (<><h3>Prévisions</h3>{S.prevision ? <Tableau colonnes={["Période", "Prévision", "Bas", "Haut"]} lignes={S.prevision.prevues.map((x) => [x.x, x.y, x.bas ?? "n/a", x.haut ?? "n/a"])} /> : <p className="muted">Aucune prévision calculée (voir Prédictions IA).</p>}</>)}
        {sec.risques && (<><h3>Risques</h3>{risques.length ? <ul>{risques.map((d) => <li key={d.id}><Badge type={d.priorite === "haute" ? "err" : "warn"}>{d.priorite}</Badge> {d.titre} — {d.justification}</li>)}</ul> : <p className="muted">Aucun risque détecté.</p>}</>)}
        {sec.reco && (<><h3>Recommandations</h3>{recos.length ? <ul>{recos.map((d) => <li key={d.id}>{d.titre} <Badge type="neutre">{d.statut}</Badge></li>)}</ul> : <p className="muted">Aucune recommandation.</p>}</>)}
      </article>
    </>
  );
}

// ---------------------------------------------------------------- Historique
export function Historique() {
  const { S, sauverAnalyse, supprimerAnalyse } = useApp();
  return (
    <>
      <Titre sous="Analyses sauvegardées dans ce projet (stockage local du navigateur)." actions={<button className="primary" onClick={sauverAnalyse} disabled={!S.brut}><Ic n="save" m />Sauvegarder l&apos;analyse actuelle</button>}>Historique</Titre>
      {!S.historique.length && <p className="muted">Aucune analyse sauvegardée pour le moment.</p>}
      {S.historique.map((a) => (
        <details className="hist" key={a.id}>
          <summary>{new Date(a.date).toLocaleString("fr-FR")} — {a.objectif || "Analyse sans objectif"} ({a.lignes} lignes)</summary>
          {a.metriques && <p><b>Modèle</b> (cible : {a.cible}) : {Object.entries(a.metriques).map(([k, v]) => `${k} = ${v}`).join(" · ")}</p>}
          {a.journal.length > 0 && <><b>Nettoyage :</b><ul>{a.journal.map((j, i) => <li key={i}>{j}</li>)}</ul></>}
          {a.insights && <><b>Insights :</b><Md>{a.insights}</Md></>}
          {a.interpretation && <><b>Interprétation :</b><Md>{a.interpretation}</Md></>}
          <button className="danger" onClick={() => { if (confirm("Supprimer définitivement cette analyse sauvegardée ?")) supprimerAnalyse(a.id); }}><Ic n="trash" m />Supprimer</button>
        </details>
      ))}
      {S.imports.length > 0 && (<><h2>Imports</h2><Tableau colonnes={["Date", "Fichier", "Statut", "Lignes"]} lignes={S.imports.map((i) => [new Date(i.date).toLocaleString("fr-FR"), i.nom, i.statut, i.lignes])} /></>)}
    </>
  );
}

// ---------------------------------------------------------------- Paramètres (administrateur)
type Statut = { fournisseur: string | null; groqConfigure: boolean; modeleParDefaut: string; authActive: boolean };
type TestRes = { ok: boolean; statut: string; message: string; diagnostic?: string | null; modele?: string; fournisseur?: string; latenceMs?: number; usage?: { total: number | null; prompt: number | null; completion: number | null }; etapes: { etape: string; ok: boolean; detail?: string }[]; date: string };
const LIB_STATUT: Record<string, string> = { connected: "Connecté", not_configured: "Non configuré", auth: "Authentification refusée", quota: "Quota / limite atteinte", timeout: "Délai dépassé", unavailable: "Service indisponible", bad_request: "Requête refusée", error: "Erreur" };

export function Parametres() {
  const { modeleLlm, setModeleLlm, usage, toutEffacer } = useApp();
  const [st, setSt] = useState<Statut | null>(null);
  const [modeles, setModeles] = useState<{ id: string; contexte: number | null }[] | null>(null);
  const [errM, setErrM] = useState<string | null>(null);
  const [test, setTest] = useState<TestRes | null>(null);
  const [histo, setHisto] = useState<TestRes[]>([]);
  const [att, setAtt] = useState(false);

  useEffect(() => {
    try { setHisto(JSON.parse(localStorage.getItem("dp_tests") ?? "[]")); } catch {}
    fetch("/api/status").then((r) => r.json()).then(setSt).catch(() => setSt(null));
    fetch("/api/groq/models").then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.erreur + (j.diagnostic ? ` — ${j.diagnostic}` : "")); setModeles(j.modeles); }).catch((e) => setErrM((e as Error).message));
  }, []);
  const tester = async () => {
    setAtt(true);
    try {
      const r = await fetch("/api/groq/test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ modele: modeleLlm || undefined }) });
      const j = (await r.json()) as TestRes;
      setTest(j);
      const h = [j, ...histo].slice(0, 20); setHisto(h); try { localStorage.setItem("dp_tests", JSON.stringify(h)); } catch {}
    } catch (e) { setTest({ ok: false, statut: "unavailable", message: "Le serveur DataPilot est injoignable : " + (e as Error).message, etapes: [], date: new Date().toISOString() }); }
    finally { setAtt(false); }
  };
  return (
    <>
      <Titre sous="Configuration administrateur de la plateforme.">Paramètres</Titre>
      <section className="card">
        <h2>Intelligence artificielle → Fournisseur Groq</h2>
        <p className="muted">Groq est utilisé ici comme moteur d&apos;inférence LLM pour l&apos;assistant conversationnel. Ce n&apos;est <b>pas</b> un modèle prédictif entraîné sur vos données.</p>
        <dl className="def">
          <dt>Fournisseur</dt><dd>Groq</dd>
          <dt>Clé API</dt><dd>{st ? (st.groqConfigure ? <Badge type="ok">Présente côté serveur</Badge> : <Badge type="warn">Non définie (GROQ_API_KEY)</Badge>) : "…"} <span className="muted">— jamais envoyée au navigateur</span></dd>
          <dt>Fournisseur actif</dt><dd>{st?.fournisseur ?? "aucun"}</dd>
          <dt>État de la connexion</dt><dd>{test ? <Badge type={test.ok ? "ok" : "err"}>{LIB_STATUT[test.statut] ?? test.statut}</Badge> : <Badge type="neutre">Non testé</Badge>}</dd>
        </dl>
        <label htmlFor="mdl">Modèle LLM (liste réellement disponible chez Groq)</label>
        <select id="mdl" value={modeleLlm} onChange={(e) => setModeleLlm(e.target.value)} disabled={!modeles}>
          <option value="">Par défaut du serveur ({st?.modeleParDefaut ?? "…"})</option>
          {modeles?.map((m) => <option key={m.id} value={m.id}>{m.id}{m.contexte ? ` — ${m.contexte.toLocaleString("fr-FR")} jetons de contexte` : ""}</option>)}
        </select>
        {errM && <div className="alerte warn">Liste des modèles indisponible : {errM}</div>}
        <p className="muted">Votre choix s&apos;applique à ce navigateur ; le serveur le vérifie contre la liste Groq avant tout appel. Modèle par défaut du serveur : variable <code>GROQ_MODEL</code>.</p>
        <div className="row"><button className="primary" onClick={tester} disabled={att}>{att ? "Test en cours…" : "Tester la connexion"}</button></div>
        {test && (
          <div className={`alerte ${test.ok ? "ok" : "err"}`} role="status">
            <b>{test.message}</b>
            <ul>{test.etapes.map((e) => <li key={e.etape}>{e.ok ? <Ic n="check" m /> : <Ic n="x" m />}{e.etape}{e.detail ? ` — ${e.detail}` : ""}</li>)}</ul>
            {test.ok && <p>Modèle utilisé : <b>{test.modele}</b> · Latence : <b>{test.latenceMs} ms</b> · Jetons : <b>{test.usage?.total ?? "non fourni"}</b></p>}
            {test.diagnostic && <p><b>Diagnostic :</b> {test.diagnostic}</p>}
          </div>
        )}
        <h3>Consommation (ce navigateur)</h3>
        <p>{usage.appels} appels IA · {usage.jetons.toLocaleString("fr-FR")} jetons comptabilisés (valeurs renvoyées par l&apos;API ; le coût réel est visible dans la console Groq).</p>
        {histo.length > 0 && (<><h3>Historique des tests</h3><Tableau colonnes={["Date", "Statut", "Modèle", "Latence (ms)", "Jetons", "Message"]} lignes={histo.map((h) => [new Date(h.date).toLocaleString("fr-FR"), LIB_STATUT[h.statut] ?? h.statut, h.modele ?? "—", h.latenceMs ?? "—", h.usage?.total ?? "—", h.message])} /></>)}
      </section>
      <section className="card">
        <h2>Données locales</h2>
        <p className="muted">Vos projets, fichiers importés, conversations et historiques sont stockés uniquement dans ce navigateur.</p>
        <button className="danger" onClick={() => { if (confirm("Effacer DÉFINITIVEMENT tous les projets et toutes les données de ce navigateur ? Cette action est irréversible.")) toutEffacer(); }}><Ic n="trash" m />Effacer toutes les données locales</button>
      </section>
      <section className="card">
        <h2>Sécurité</h2>
        <ul>
          <li>Contrôle d&apos;accès : {st?.authActive ? <Badge type="ok">Actif (mot de passe APP_PASSWORD)</Badge> : <Badge type="warn">Désactivé — définissez APP_PASSWORD pour protéger la plateforme</Badge>}</li>
          <li>Isolation : chaque projet est stocké dans le navigateur de son utilisateur (IndexedDB) ; aucun jeu de données n&apos;est conservé sur le serveur.</li>
          <li>Données transmises à l&apos;IA : agrégats uniquement ; colonnes au nom sensible (nom, email, téléphone…) exclues.</li>
          <li>Limites : 30 requêtes IA / 5 min par adresse IP, requêtes ≤ 120 Ko, importation ≤ 15 Mo.</li>
          <li>Le LLM ne peut ni exécuter de code, ni modifier des données.</li>
        </ul>
      </section>
    </>
  );
}
