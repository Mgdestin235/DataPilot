"use client";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useState, type ReactNode } from "react";
import type { Table } from "@/lib/data";
import { useApp } from "@/lib/store";
import { appliquerFiltres, resumeFiltres, serieMensuelle, valeursDistinctes } from "@/lib/stats";
import type { Visuel } from "@/lib/facts";
import { Bars, LineChart } from "./charts";

export const Md = ({ children }: { children: string }) => <div className="md"><ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown></div>;

export function Tableau({ colonnes, lignes, max = 50 }: { colonnes: string[]; lignes: (string | number | null)[][]; max?: number }) {
  return (
    <div className="table-wrap" tabIndex={0}>
      <table>
        <thead><tr>{colonnes.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>{lignes.slice(0, max).map((l, i) => <tr key={i}>{l.map((v, j) => <td key={j}>{v === null ? "" : String(v)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
export const TableauDonnees = ({ t, max = 50 }: { t: Table; max?: number }) => <Tableau colonnes={t.columns} lignes={t.rows.slice(0, max).map((r) => t.columns.map((c) => r[c]))} max={max} />;

export function Vide({ titre, texte, action }: { titre: string; texte: string; action?: ReactNode }) {
  return (
    <div className="vide">
      <div className="vide-ico" aria-hidden>📂</div>
      <h3>{titre}</h3><p className="muted">{texte}</p>{action}
    </div>
  );
}
export function VideDonnees({ texte = "Importez un fichier CSV, Excel ou JSON pour commencer." }: { texte?: string }) {
  const { aller, chargerDemo } = useApp();
  return <Vide titre="Aucune donnée dans ce projet" texte={texte} action={<div className="row" style={{ justifyContent: "center" }}><button className="primary" onClick={() => aller("collecte")}>Importer un fichier</button><button onClick={chargerDemo}>Charger le jeu de démonstration</button></div>} />;
}

export function Titre({ children, sous, actions }: { children: ReactNode; sous?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-titre">
      <div><h1>{children}</h1>{sous && <p className="muted">{sous}</p>}</div>
      {actions && <div className="row">{actions}</div>}
    </header>
  );
}

export function Badge({ type, children }: { type: "ok" | "warn" | "err" | "ia" | "neutre"; children: ReactNode }) {
  return <span className={`badge b-${type}`}>{children}</span>;
}

/** Visuels déterministes joints aux réponses de l'assistant (tableaux / courbes / barres). */
export function Visuels({ v }: { v: Visuel[] }) {
  return <>{v.map((x, i) => (
    <div className="visuel" key={i}>
      <div className="visuel-titre">{x.titre}</div>
      {x.type === "table" && <Tableau colonnes={x.colonnes} lignes={x.lignes} max={12} />}
      {x.type === "line" && <LineChart series={x.series.map((s) => ({ ...s }))} hauteur={200} titre={x.titre} />}
      {x.type === "bars" && <Bars items={x.items} />}
    </div>
  ))}</>;
}

/** Barre de filtres globale (période + catégories) synchronisée avec tout le tableau de bord. */
export function BarreFiltres() {
  const { S, base, cols, setFiltres } = useApp();
  if (!base) return null;
  const f = S.filtres;
  const mois = cols.dateCol ? [...new Set(serieMensuelle(base, cols.dateCol, cols.numCols[0] ?? "").map((p) => p.x))] : [];
  const cats = cols.catCols.slice(0, 3);
  const actifs = !!(f.from || f.to || Object.values(f.cats).some(Boolean));
  return (
    <div className="filtres" role="group" aria-label="Filtres">
      {mois.length > 0 && (<>
        <label>Du <select value={f.from ?? ""} onChange={(e) => setFiltres({ ...f, from: e.target.value || undefined })}><option value="">début</option>{mois.map((m) => <option key={m}>{m}</option>)}</select></label>
        <label>au <select value={f.to ?? ""} onChange={(e) => setFiltres({ ...f, to: e.target.value || undefined })}><option value="">fin</option>{mois.map((m) => <option key={m}>{m}</option>)}</select></label>
      </>)}
      {cats.map((c) => (
        <label key={c}>{c} <select value={f.cats[c] ?? ""} onChange={(e) => setFiltres({ ...f, cats: { ...f.cats, [c]: e.target.value } })}><option value="">tous</option>{valeursDistinctes(base, c).map((v) => <option key={v}>{v}</option>)}</select></label>
      ))}
      {actifs && <button className="lien" onClick={() => setFiltres({ cats: {} })}>Réinitialiser</button>}
      <span className="muted">{appliquerFiltres(base, f, cols.dateCol).rows.length} / {base.rows.length} lignes — {resumeFiltres(f)}</span>
    </div>
  );
}

export function Modal({ titre, onClose, children }: { titre: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-fond" onClick={onClose} role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-label={titre} onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between" }}><h2 style={{ margin: 0 }}>{titre}</h2><button onClick={onClose} aria-label="Fermer">✕</button></div>
        {children}
      </div>
    </div>
  );
}

export function useCopie() {
  const [ok, setOk] = useState<string | null>(null);
  return { ok, copier: async (id: string, texte: string) => { try { await navigator.clipboard.writeText(texte); setOk(id); setTimeout(() => setOk(null), 1500); } catch {} } };
}
export function telecharger(texte: string, nom: string, type = "text/markdown") {
  const u = URL.createObjectURL(new Blob([texte], { type })); const a = document.createElement("a"); a.href = u; a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(u), 3000);
}
