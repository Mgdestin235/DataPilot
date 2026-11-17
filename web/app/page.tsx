"use client";

import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import {
  appliquerActions, contexte, entrainer, nbDoublons, nbManquantes, profil, resumeModele,
  type Action, type ModelResult, type Table,
} from "@/lib/data";
import { exportExcel, exportPptx, lireFichier } from "@/lib/files";

type Msg = { role: "user" | "assistant"; content: string };
type Analyse = {
  id: string; date: string; objectif: string; lignes: number; insights: string | null;
  journal: string[]; metriques: Record<string, string | number> | null; cible: string | null; interpretation: string | null;
};

const ONGLETS = ["🔍 Diagnostic", "🤖 Analyse IA", "🧹 Nettoyage", "📈 Prédiction", "💬 Chat", "📤 Exports", "🗂️ Historique"];

function Tableau({ t, max = 50 }: { t: Table; max?: number }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{t.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {t.rows.slice(0, max).map((r, i) => (
            <tr key={i}>{t.columns.map((c) => <td key={c}>{r[c] === null ? "" : String(r[c])}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Md = ({ children }: { children: string }) => <div className="md"><ReactMarkdown>{children}</ReactMarkdown></div>;

export default function Page() {
  const [apiKey, setApiKey] = useState("");
  const [objectif, setObjectif] = useState("");
  const [brut, setBrut] = useState<Table | null>(null);
  const [propre, setPropre] = useState<Table | null>(null);
  const [journal, setJournal] = useState<string[]>([]);
  const [insights, setInsights] = useState<string | null>(null);
  const [actions, setActions] = useState<Action[] | null>(null);
  const [valides, setValides] = useState<Set<string>>(new Set());
  const [modele, setModele] = useState<ModelResult | null>(null);
  const [interpretation, setInterpretation] = useState<string | null>(null);
  const [chat, setChat] = useState<Msg[]>([]);
  const [question, setQuestion] = useState("");
  const [cible, setCible] = useState("");
  const [features, setFeatures] = useState<string[]>([]);
  const [titrePpt, setTitrePpt] = useState("Analyse de données");
  const [onglet, setOnglet] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [historique, setHistorique] = useState<Analyse[]>([]);

  useEffect(() => {
    try {
      setApiKey(sessionStorage.getItem("dp_key") ?? "");
      setObjectif(localStorage.getItem("dp_obj") ?? "");
      setHistorique(JSON.parse(localStorage.getItem("dp_hist") ?? "[]"));
    } catch {}
  }, []);
  useEffect(() => { try { sessionStorage.setItem("dp_key", apiKey); } catch {} }, [apiKey]);
  useEffect(() => { try { localStorage.setItem("dp_obj", objectif); } catch {} }, [objectif]);

  const actif = propre ?? brut;

  const reset = (t: Table) => {
    setBrut(t); setPropre(null); setJournal([]); setInsights(null); setActions(null);
    setValides(new Set()); setModele(null); setInterpretation(null); setChat([]); setErreur(null);
    setCible(t.columns[t.columns.length - 1] ?? "");
    setFeatures(t.columns.slice(0, -1).slice(0, 8));
  };

  async function charger(f: File) {
    try { reset(await lireFichier(f)); } catch (e) { setErreur(`Lecture impossible : ${(e as Error).message}`); }
  }
  async function chargerDemo() {
    const txt = await (await fetch("/demo_ventes.csv")).text();
    reset(await lireFichier(new File([txt], "demo_ventes.csv")));
  }

  async function appel<T>(nom: string, body: object): Promise<T | null> {
    setBusy(nom); setErreur(null);
    try {
      const r = await fetch("/api/claude", {
        method: "POST",
        headers: { "content-type": "application/json", ...(apiKey ? { "x-api-key": apiKey } : {}) },
        body: JSON.stringify(body),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      return j as T;
    } catch (e) {
      setErreur((e as Error).message);
      return null;
    } finally { setBusy(null); }
  }

  const analyser = async () => {
    const r = await appel<{ texte: string }>("analyse", { action: "analyser", contexte: contexte(actif!), objectif });
    if (r) setInsights(r.texte);
  };
  const proposer = async () => {
    const r = await appel<{ actions: Action[] }>("nettoyage", { action: "nettoyage", contexte: contexte(brut!) });
    if (r) { setActions(r.actions); setValides(new Set()); }
  };
  const appliquer = () => {
    const res = appliquerActions(brut!, actions!.filter((a) => valides.has(a.id)));
    setPropre(res.table); setJournal(res.journal);
    setCible(res.table.columns[res.table.columns.length - 1] ?? "");
    setFeatures(res.table.columns.slice(0, -1).slice(0, 8));
    setModele(null); setInterpretation(null);
  };
  const lancerModele = () => {
    setBusy("modele"); setErreur(null);
    setTimeout(() => {
      try { setModele(entrainer(actif!, cible, features.filter((f) => f !== cible))); setInterpretation(null); }
      catch (e) { setErreur(`Erreur d'entraînement : ${(e as Error).message}`); }
      setBusy(null);
    }, 30);
  };
  const interpreter = async () => {
    const r = await appel<{ texte: string }>("interp", { action: "interpreter", resumeModele: resumeModele(modele!), objectif });
    if (r) setInterpretation(r.texte);
  };
  const envoyer = async () => {
    const q = question.trim();
    if (!q) return;
    setQuestion("");
    const hist = chat;
    setChat([...hist, { role: "user", content: q }]);
    const r = await appel<{ texte: string }>("chat", { action: "chat", contexte: contexte(actif!, 5), historique: hist, question: q });
    setChat((c) => [...c, { role: "assistant", content: r ? r.texte : "Erreur : voir le message en haut de page." }]);
  };
  const sauver = () => {
    const a: Analyse = {
      id: crypto.randomUUID(), date: new Date().toISOString(), objectif, lignes: actif!.rows.length, insights, journal,
      metriques: modele?.metriques ?? null, cible: modele?.cible ?? null, interpretation,
    };
    const h = [a, ...historique].slice(0, 50);
    setHistorique(h);
    try { localStorage.setItem("dp_hist", JSON.stringify(h)); } catch {}
  };
  const supprimer = (id: string) => {
    const h = historique.filter((a) => a.id !== id);
    setHistorique(h);
    try { localStorage.setItem("dp_hist", JSON.stringify(h)); } catch {}
  };

  const aide = (txt: string) => <p className="muted">{txt}</p>;

  return (
    <div className="layout">
      <aside className="side">
        <div><h1>📊 DataPilot</h1><div className="muted">Claude propose — vous validez.</div></div>
        <div>
          <label>Clé API Anthropic</label>
          <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="sk-ant-… (optionnel si configurée sur le serveur)" />
          <div className="muted">Gardée dans cet onglet uniquement.</div>
        </div>
        <div>
          <label>Objectif métier</label>
          <textarea value={objectif} onChange={(e) => setObjectif(e.target.value)} placeholder="Ex. : prédire les ventes du prochain trimestre" />
        </div>
        <div>
          <label>Fichier de données (.csv, .xlsx)</label>
          <input type="file" accept=".csv,.xlsx" onChange={(e) => e.target.files?.[0] && charger(e.target.files[0])} />
        </div>
        <button onClick={chargerDemo}>📁 Charger le jeu de démonstration</button>
        {brut && <div className="ok">{brut.rows.length} lignes × {brut.columns.length} colonnes</div>}
        <div className="muted">Vos données restent dans le navigateur ; seuls un résumé statistique et un échantillon de 15 lignes sont envoyés à Claude.</div>
      </aside>

      <main className="main">
        {erreur && <div className="card err" style={{ marginBottom: 16 }}>{erreur}</div>}

        {!actif ? (
          <div className="card">
            <h2>Bienvenue dans DataPilot</h2>
            <p><b>Votre pipeline d&apos;analyse de données, supervisé par vous, assisté par Claude.</b></p>
            <ol>
              <li><b>Chargez</b> un fichier Excel ou CSV (barre latérale)</li>
              <li><b>Explorez</b> le diagnostic qualité automatique</li>
              <li><b>Analysez</b> avec Claude : insights orientés décision</li>
              <li><b>Nettoyez</b> : Claude propose, vous cochez ce que vous validez</li>
              <li><b>Prédisez</b> : modèle entraîné dans votre navigateur, interprété par Claude</li>
              <li><b>Exportez</b> : Excel structuré pour Power BI + présentation PowerPoint</li>
            </ol>
          </div>
        ) : (
          <>
            <div className="tabs">
              {ONGLETS.map((o, i) => <button key={o} className={`tab ${i === onglet ? "on" : ""}`} onClick={() => setOnglet(i)}>{o}</button>)}
            </div>

            {onglet === 0 && (
              <>
                <h2>Diagnostic qualité ({propre ? "données nettoyées" : "données brutes"})</h2>
                <div className="metrics">
                  <div className="metric">Lignes<b>{actif.rows.length}</b></div>
                  <div className="metric">Colonnes<b>{actif.columns.length}</b></div>
                  <div className="metric">Valeurs manquantes<b>{nbManquantes(actif)}</b></div>
                  <div className="metric">Doublons<b>{nbDoublons(actif)}</b></div>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Colonne</th><th>Type</th><th>Manquantes</th><th>% Manquantes</th><th>Valeurs uniques</th></tr></thead>
                    <tbody>{profil(actif).map((p) => <tr key={p.colonne}><td>{p.colonne}</td><td>{p.type}</td><td>{p.manquantes}</td><td>{p.pct}</td><td>{p.uniques}</td></tr>)}</tbody>
                  </table>
                </div>
                <h3>Aperçu</h3>
                <Tableau t={actif} />
              </>
            )}

            {onglet === 1 && (
              <>
                <h2>Analyse exploratoire par Claude</h2>
                <div className="row"><button className="primary" disabled={!!busy} onClick={analyser}>{busy === "analyse" ? "Claude analyse…" : "🤖 Lancer l'analyse"}</button></div>
                {insights && <div className="card"><Md>{insights}</Md></div>}
              </>
            )}

            {onglet === 2 && (
              <>
                <h2>Nettoyage supervisé</h2>
                {aide("Claude propose des actions ; seules celles que vous cochez seront appliquées.")}
                <div className="row"><button disabled={!!busy} onClick={proposer}>{busy === "nettoyage" ? "Claude examine…" : "🤖 Proposer des actions de nettoyage"}</button></div>
                {actions && actions.length === 0 && <p className="muted">Aucune action proposée : les données semblent propres.</p>}
                {actions?.map((a) => (
                  <label key={a.id} className="check" style={{ fontWeight: 400 }}>
                    <input type="checkbox" checked={valides.has(a.id)} onChange={(e) => {
                      const s = new Set(valides); e.target.checked ? s.add(a.id) : s.delete(a.id); setValides(s);
                    }} />
                    <span><b>{a.titre}</b> — {a.description}</span>
                  </label>
                ))}
                {actions && actions.length > 0 && (
                  <div className="row"><button className="primary" disabled={!valides.size} onClick={appliquer}>✅ Appliquer les {valides.size} actions validées</button></div>
                )}
                {journal.length > 0 && (<><h3>Journal des transformations</h3><ul>{journal.map((j, i) => <li key={i}>{j}</li>)}</ul></>)}
              </>
            )}

            {onglet === 3 && (
              <>
                <h2>Modélisation prédictive (dans le navigateur) + interprétation Claude</h2>
                <div className="row">
                  <div style={{ minWidth: 240 }}>
                    <label>Variable à prédire (cible)</label>
                    <select value={cible} onChange={(e) => setCible(e.target.value)}>{actif.columns.map((c) => <option key={c}>{c}</option>)}</select>
                  </div>
                </div>
                <label>Variables explicatives</label>
                <div className="row">
                  {actif.columns.filter((c) => c !== cible).map((c) => (
                    <label key={c} style={{ fontWeight: 400, display: "flex", gap: 4, margin: 0 }}>
                      <input type="checkbox" checked={features.includes(c)} onChange={(e) => setFeatures(e.target.checked ? [...features, c] : features.filter((f) => f !== c))} />{c}
                    </label>
                  ))}
                </div>
                <div className="row"><button className="primary" disabled={!!busy || !features.length} onClick={lancerModele}>{busy === "modele" ? "Entraînement…" : "📈 Entraîner le modèle"}</button></div>
                {modele && (
                  <>
                    <h3>Métriques de performance</h3>
                    <div className="metrics">{Object.entries(modele.metriques).map(([k, v]) => <div className="metric" key={k}>{k}<b>{v}</b></div>)}</div>
                    <h3>Importance des variables</h3>
                    {modele.importances.map((i) => (
                      <div className="barrow" key={i.variable}>
                        <span>{i.variable}</span>
                        <div><div className="bar" style={{ width: `${Math.max(2, i.importance * 100)}%` }} /></div>
                        <span>{i.importance}</span>
                      </div>
                    ))}
                    <h3>Prédictions (aperçu)</h3>
                    <Tableau t={modele.predictions} max={30} />
                    <div className="row" style={{ marginTop: 14 }}><button disabled={!!busy} onClick={interpreter}>{busy === "interp" ? "Claude interprète…" : "🤖 Faire interpréter par Claude"}</button></div>
                    {interpretation && <div className="card"><Md>{interpretation}</Md></div>}
                  </>
                )}
              </>
            )}

            {onglet === 4 && (
              <>
                <h2>Discuter avec Claude à propos de vos données</h2>
                <div className="chat">{chat.map((m, i) => <div key={i} className={`msg ${m.role}`}><Md>{m.content}</Md></div>)}</div>
                {busy === "chat" && <p className="muted">Claude réfléchit…</p>}
                <div className="row">
                  <input type="text" style={{ flex: 1 }} value={question} placeholder="Posez une question sur vos données…"
                    onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !busy && envoyer()} />
                  <button className="primary" disabled={!!busy || !question.trim()} onClick={envoyer}>Envoyer</button>
                </div>
              </>
            )}

            {onglet === 5 && (
              <>
                <h2>Exports</h2>
                <h3>1. Excel structuré (à importer dans Power BI)</h3>
                <div className="row"><button className="primary" onClick={() => exportExcel(actif, journal, modele?.predictions ?? null)}>⬇️ Télécharger le classeur Excel</button></div>
                {aide("Onglets : Donnees (table propre), Journal (transformations), Predictions (si modèle entraîné).")}
                <h3>2. Présentation PowerPoint</h3>
                <div className="row" style={{ maxWidth: 420 }}><input type="text" value={titrePpt} onChange={(e) => setTitrePpt(e.target.value)} /></div>
                {!insights && aide("Lancez d'abord l'Analyse IA pour enrichir la présentation.")}
                <div className="row"><button className="primary" onClick={() => exportPptx(titrePpt, objectif, insights ?? "", interpretation, modele)}>⬇️ Générer et télécharger le PowerPoint</button></div>
              </>
            )}

            {onglet === 6 && (
              <>
                <h2>Historique des analyses</h2>
                {aide("Stocké dans ce navigateur (localStorage).")}
                <div className="row"><button onClick={sauver}>💾 Sauvegarder l&apos;analyse actuelle</button></div>
                {!historique.length && <p className="muted">Aucune analyse sauvegardée pour le moment.</p>}
                {historique.map((a) => (
                  <details className="hist" key={a.id}>
                    <summary>{a.date.slice(0, 16).replace("T", " ")} — {a.objectif || "Analyse sans objectif"} ({a.lignes} lignes)</summary>
                    {a.metriques && <p><b>Modèle</b> (cible : {a.cible}) : {Object.entries(a.metriques).map(([k, v]) => `${k} = ${v}`).join(" · ")}</p>}
                    {a.journal.length > 0 && <><b>Nettoyage :</b><ul>{a.journal.map((j, i) => <li key={i}>{j}</li>)}</ul></>}
                    {a.insights && <><b>Insights :</b><Md>{a.insights}</Md></>}
                    {a.interpretation && <><b>Interprétation du modèle :</b><Md>{a.interpretation}</Md></>}
                    <button onClick={() => supprimer(a.id)}>🗑️ Supprimer</button>
                  </details>
                ))}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
