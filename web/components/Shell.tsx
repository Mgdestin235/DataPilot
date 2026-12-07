"use client";
import { useEffect, useRef, useState } from "react";
import { Ic } from "./Icon";
import { useApp, type Vue } from "@/lib/store";
import { Assistant } from "./Assistant";
import { Modal } from "./Common";
import { Dashboard, Collecte, Qualite, Preparation } from "./Vues1";
import { Statistiques, Visualisation, Predictions, Interpretation, Decision } from "./Vues2";
import { Rapports, Historique, Parametres } from "./Vues3";

const NAV: { id: Vue; ico: string; lib: string }[] = [
  { id: "dashboard", ico: "home", lib: "Tableau de bord" },
  { id: "collecte", ico: "database", lib: "Collecte des données" },
  { id: "qualite", ico: "eraser", lib: "Qualité et nettoyage" },
  { id: "preparation", ico: "puzzle", lib: "Préparation des données" },
  { id: "statistiques", ico: "chart", lib: "Analyse statistique" },
  { id: "visualisation", ico: "line", lib: "Visualisation" },
  { id: "decision", ico: "target", lib: "Aide à la décision" },
  { id: "predictions", ico: "trend", lib: "Prédictions IA" },
  { id: "interpretation", ico: "brain", lib: "Interprétation" },
  { id: "assistant", ico: "message", lib: "Assistant DataPilot IA" },
  { id: "rapports", ico: "file", lib: "Rapports et exports" },
  { id: "historique", ico: "history", lib: "Historique" },
  { id: "parametres", ico: "settings", lib: "Paramètres" },
];

export function Shell() {
  const { S, vue, aller, projets, projetId, projet, changerProjet, creerProjet, renommerProjet, supprimerProjet, chargementProjet, stockage } = useApp();
  const [reduit, setReduit] = useState(false);
  const [menu, setMenu] = useState(false);
  const [panneau, setPanneau] = useState(true);
  const [largeur, setLargeur] = useState(290);
  const [theme, setTheme] = useState<"auto" | "light" | "dark">("auto");
  const [aide, setAide] = useState(false);
  const drag = useRef(false);

  useEffect(() => {
    try {
      setReduit(localStorage.getItem("dp_reduit") === "1");
      setLargeur(Number(localStorage.getItem("dp_larg2")) || 290);
      setPanneau(localStorage.getItem("dp_panneau") !== "0");
      setTheme((localStorage.getItem("dp_theme") as "auto" | "light" | "dark") || "auto");
    } catch {}
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme === "auto" ? "" : theme; try { localStorage.setItem("dp_theme", theme); } catch {} }, [theme]);
  useEffect(() => { try { localStorage.setItem("dp_reduit", reduit ? "1" : "0"); localStorage.setItem("dp_panneau", panneau ? "1" : "0"); } catch {} }, [reduit, panneau]);
  useEffect(() => {
    const move = (e: PointerEvent) => { if (drag.current) setLargeur(Math.max(250, Math.min(560, window.innerWidth - e.clientX))); };
    const up = () => { if (drag.current) { drag.current = false; document.body.style.userSelect = ""; try { localStorage.setItem("dp_larg2", String(largeur)); } catch {} } };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [largeur]);
  useEffect(() => { setMenu(false); window.scrollTo({ top: 0 }); }, [vue]);

  const alertes = S.decisions.filter((d) => d.statut === "proposee" && d.type === "risque").length;
  const pleinEcran = vue === "assistant";
  const rendu = {
    dashboard: <Dashboard />, collecte: <Collecte />, qualite: <Qualite />, preparation: <Preparation />, statistiques: <Statistiques />, visualisation: <Visualisation />,
    predictions: <Predictions />, interpretation: <Interpretation />, decision: <Decision />, assistant: <Assistant plein />, rapports: <Rapports />, historique: <Historique />, parametres: <Parametres />,
  }[vue];

  return (
    <div className={`app ${reduit ? "reduit" : ""} ${panneau && !pleinEcran ? "avec-panneau" : ""}`} style={{ ["--larg-ass" as string]: `${largeur}px` }}>
      <a className="skip" href="#contenu">Aller au contenu</a>
      {menu && <div className="voile" onClick={() => setMenu(false)} />}
      <aside className={`side ${menu ? "ouvert" : ""}`} aria-label="Navigation principale">
        <div className="logo"><span className="logo-ico" aria-hidden><Ic n="chart" s={22} /></span><div className="logo-txt"><b>DataPilot <em>IA</em></b><small>Données • Analyse • Prédiction • Décision</small></div></div>
        <nav>
          {NAV.map((n) => (
            <button key={n.id} className={`nav ${vue === n.id ? "on" : ""}`} onClick={() => aller(n.id)} title={n.lib} aria-current={vue === n.id ? "page" : undefined}>
              <span className="nav-ico" aria-hidden><Ic n={n.ico} s={19} /></span><span className="nav-lib">{n.lib}</span>
            </button>
          ))}
        </nav>
        <div className="side-pied">
          <div className="etat" title="Stockage local du projet"><i className={stockage === "ok" ? "pt ok" : "pt err"} /><span className="nav-lib">{stockage === "ok" ? "Projet enregistré localement" : "Stockage local indisponible"}</span></div>
          <button className="nav replier" onClick={() => setReduit(!reduit)} title={reduit ? "Déployer le menu" : "Réduire le menu"} aria-label="Réduire ou déployer le menu"><span className="nav-ico" aria-hidden>{reduit ? "»" : "«"}</span><span className="nav-lib">Réduire le menu</span></button>
        </div>
      </aside>

      <div className="centre">
        <header className="top">
          <button className="burger" onClick={() => setMenu(true)} aria-label="Ouvrir le menu"><Ic n="menu" /></button>
          <div className="projet-sel">
            <Ic n="folder" />
            <label className="sr" htmlFor="projet">Projet en cours</label>
            <select id="projet" value={projetId} onChange={(e) => changerProjet(e.target.value)}>{projets.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}</select>
          </div>
          <button className="mini" onClick={() => { const n = prompt("Nom du nouveau projet ?"); if (n) creerProjet(n); }}>+ Projet</button>
          <button className="mini" onClick={() => { const n = prompt("Renommer le projet :", projet.nom); if (n) renommerProjet(n); }}>Renommer</button>
          <button className="mini danger" onClick={() => { if (confirm(`Supprimer définitivement le projet « ${projet.nom} » et toutes ses données locales ? Cette action est irréversible.`)) supprimerProjet(); }}>Supprimer</button>
          <span style={{ flex: 1 }} />
          <button className="icone" onClick={() => aller("decision")} aria-label={`${alertes} alertes`} title="Risques à examiner"><Ic n="bell" />{alertes > 0 && <b className="pastille">{alertes}</b>}</button>
          <button className="icone" onClick={() => setAide(true)} aria-label="Aide" title="Aide">?</button>
          <button className="icone" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label="Basculer clair/sombre" title="Thème clair / sombre">{theme === "dark" ? <Ic n="sun" /> : <Ic n="moon" />}</button>
          {!panneau && !pleinEcran && <button className="mini primary" onClick={() => setPanneau(true)}><Ic n="sparkles" m />Assistant</button>}
        </header>
        <main id="contenu" className="contenu" tabIndex={-1}>
          {chargementProjet ? <div className="skeleton" aria-busy="true" role="status">Chargement du projet…</div> : rendu}
        </main>
      </div>

      {panneau && !pleinEcran && (
        <>
          <div className="poignee" onPointerDown={() => { drag.current = true; document.body.style.userSelect = "none"; }} role="separator" aria-orientation="vertical" aria-label="Redimensionner l'assistant" />
          <div className="panneau"><Assistant onClose={() => setPanneau(false)} /></div>
        </>
      )}
      {!pleinEcran && <button className="fab" onClick={() => aller("assistant")} aria-label="Ouvrir l'assistant"><Ic n="sparkles" s={24} /></button>}
      {aide && (
        <Modal titre="Aide rapide" onClose={() => setAide(false)}>
          <ol><li><b>Collecte</b> : importez un CSV, Excel ou JSON.</li><li><b>Qualité</b> : examinez le rapport, approuvez les corrections.</li><li><b>Préparation</b> : confirmez date et variable cible.</li><li><b>Analyse / Visualisation</b> : statistiques et graphiques filtrables.</li><li><b>Prédictions</b> : modèles locaux (régression, classification, séries temporelles, anomalies).</li><li><b>Décision</b> : acceptez, modifiez ou rejetez les recommandations.</li><li><b>Assistant</b> : l&apos;IA explique des résultats calculés par la plateforme.</li></ol>
          <p className="muted">Vos données restent dans ce navigateur ; seuls des agrégats sont transmis à l&apos;IA.</p>
        </Modal>
      )}
    </div>
  );
}
