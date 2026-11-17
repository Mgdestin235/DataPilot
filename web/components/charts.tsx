"use client";
import { useRef, useState } from "react";
import type { Point } from "@/lib/stats";

export const PALETTE = ["#2563eb", "#16a34a", "#7c3aed", "#f59e0b", "#0ea5e9", "#ec4899"];
const AXE = "#64748b";
const GRILLE = "#cbd5e1";
const nf = (n: number) => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString("fr-FR") : String(Math.round(n * 100) / 100));

export type Serie = { nom: string; points: Point[]; couleur?: string; pointille?: boolean; bande?: { x: string; bas: number; haut: number }[] };

export function LineChart({ series, hauteur = 260, titre, zoom }: { series: Serie[]; hauteur?: number; titre?: string; zoom?: [number, number] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = hauteur, m = { l: 52, r: 14, t: 14, b: 30 };
  let xs = [...new Set(series.flatMap((s) => s.points.map((p) => p.x)))].sort();
  if (zoom) xs = xs.slice(Math.floor(zoom[0] * xs.length), Math.max(Math.ceil(zoom[1] * xs.length), 2));
  if (!xs.length) return <div className="vide-mini">Aucune donnée à afficher.</div>;
  const set = new Set(xs);
  const ys = series.flatMap((s) => [...s.points.filter((p) => set.has(p.x)).map((p) => p.y), ...(s.bande ?? []).filter((b) => set.has(b.x)).flatMap((b) => [b.bas, b.haut])]);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  const X = (i: number) => m.l + (xs.length === 1 ? 0 : (i * (W - m.l - m.r)) / (xs.length - 1));
  const Y = (v: number) => m.t + ((hi - v) * (H - m.t - m.b)) / (hi - lo);
  const chemin = (pts: Point[]) => pts.filter((p) => set.has(p.x)).map((p, i) => `${i ? "L" : "M"}${X(xs.indexOf(p.x)).toFixed(1)},${Y(p.y).toFixed(1)}`).join(" ");
  const ticksY = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4);
  const pasX = Math.max(1, Math.ceil(xs.length / 8));
  const svgRef = useRef<SVGSVGElement>(null);
  const bouge = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - m.l) / (W - m.l - m.r)) * (xs.length - 1));
    setHover(Math.max(0, Math.min(xs.length - 1, i)));
  };
  return (
    <div className="chart" data-titre={titre}>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={titre ?? "Graphique en courbes"} onPointerMove={bouge} onPointerLeave={() => setHover(null)} style={{ width: "100%", height: "auto", touchAction: "pan-y" }}>
        {ticksY.map((v, i) => (<g key={i}><line x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} stroke={GRILLE} strokeDasharray="3 4" opacity=".6" /><text x={m.l - 6} y={Y(v) + 4} fontSize="11" textAnchor="end" fill={AXE}>{nf(v)}</text></g>))}
        {xs.map((x, i) => (i % pasX === 0 ? <text key={x} x={X(i)} y={H - 8} fontSize="11" textAnchor="middle" fill={AXE}>{x}</text> : null))}
        {series.map((s, k) => {
          const c = s.couleur ?? PALETTE[k % PALETTE.length];
          const b = (s.bande ?? []).filter((q) => set.has(q.x));
          return (
            <g key={s.nom}>
              {b.length > 1 && <path d={`${b.map((q, i) => `${i ? "L" : "M"}${X(xs.indexOf(q.x))},${Y(q.haut)}`).join(" ")} ${[...b].reverse().map((q) => `L${X(xs.indexOf(q.x))},${Y(q.bas)}`).join(" ")} Z`} fill={c} opacity=".15" />}
              <path d={chemin(s.points)} fill="none" stroke={c} strokeWidth="2.4" strokeDasharray={s.pointille ? "6 5" : undefined} strokeLinecap="round" strokeLinejoin="round" />
              {s.points.filter((p) => set.has(p.x)).length <= 36 && s.points.filter((p) => set.has(p.x)).map((p) => <circle key={p.x} cx={X(xs.indexOf(p.x))} cy={Y(p.y)} r="3" fill={c} />)}
            </g>
          );
        })}
        {hover !== null && (<g><line x1={X(hover)} x2={X(hover)} y1={m.t} y2={H - m.b} stroke={AXE} opacity=".5" />
          {series.map((s, k) => { const p = s.points.find((q) => q.x === xs[hover]); return p ? <circle key={s.nom} cx={X(hover)} cy={Y(p.y)} r="5" fill={s.couleur ?? PALETTE[k % PALETTE.length]} stroke="#fff" strokeWidth="2" /> : null; })}</g>)}
      </svg>
      {hover !== null && (
        <div className="tip" style={{ left: `${Math.min(70, Math.max(2, (X(hover) / W) * 100))}%` }}>
          <b>{xs[hover]}</b>
          {series.map((s, k) => { const p = s.points.find((q) => q.x === xs[hover]); const b = s.bande?.find((q) => q.x === xs[hover]); return p ? <div key={s.nom}><i style={{ background: s.couleur ?? PALETTE[k % PALETTE.length] }} />{s.nom} : <b>{nf(p.y)}</b>{b ? ` (${nf(b.bas)} – ${nf(b.haut)})` : ""}</div> : null; })}
        </div>
      )}
      <div className="legend">{series.map((s, k) => <span key={s.nom}><i style={{ background: s.couleur ?? PALETTE[k % PALETTE.length] }} />{s.nom}{s.pointille ? " (prévision)" : ""}</span>)}</div>
    </div>
  );
}

export function Donut({ items, centre, sous }: { items: { label: string; valeur: number }[]; centre?: string; sous?: string }) {
  const [sel, setSel] = useState<number | null>(null);
  const total = items.reduce((s, i) => s + Math.max(i.valeur, 0), 0) || 1;
  const R = 70, r = 46; let a0 = -Math.PI / 2;
  const arcs = items.map((it, i) => {
    const a1 = a0 + (Math.max(it.valeur, 0) / total) * Math.PI * 2 - 0.0001, g = a1 - a0 > Math.PI ? 1 : 0;
    const P = (rad: number, a: number) => `${(100 + rad * Math.cos(a)).toFixed(2)},${(100 + rad * Math.sin(a)).toFixed(2)}`;
    const d = `M${P(R, a0)} A${R},${R} 0 ${g} 1 ${P(R, a1)} L${P(r, a1)} A${r},${r} 0 ${g} 0 ${P(r, a0)} Z`;
    a0 = a1 + 0.0001; return { d, c: PALETTE[i % PALETTE.length], ...it };
  });
  return (
    <div className="donut chart" data-titre="Répartition">
      <svg viewBox="0 0 200 200" role="img" aria-label="Répartition en anneau" style={{ width: 170, height: 170, flex: "none" }}>
        {arcs.map((a, i) => <path key={a.label} d={a.d} fill={a.c} opacity={sel === null || sel === i ? 1 : 0.35} onPointerEnter={() => setSel(i)} onPointerLeave={() => setSel(null)} />)}
        <text x="100" y="98" textAnchor="middle" fontSize="18" fontWeight="700" fill={AXE}>{sel !== null ? `${Math.round((1000 * items[sel].valeur) / total) / 10} %` : centre}</text>
        <text x="100" y="116" textAnchor="middle" fontSize="10" fill={AXE}>{sel !== null ? items[sel].label : sous}</text>
      </svg>
      <ul className="legend-col">{arcs.map((a, i) => <li key={a.label} onPointerEnter={() => setSel(i)} onPointerLeave={() => setSel(null)}><i style={{ background: a.c }} />{a.label}<b>{Math.round((1000 * a.valeur) / total) / 10} %</b></li>)}</ul>
    </div>
  );
}

export function Bars({ items, couleur = PALETTE[0] }: { items: { label: string; valeur: number }[]; couleur?: string }) {
  const mx = Math.max(...items.map((i) => Math.abs(i.valeur)), 1e-9);
  return (
    <div className="bars chart" data-titre="Barres">
      {items.map((i) => (
        <div className="barrow" key={i.label} title={`${i.label} : ${nf(i.valeur)}`}>
          <span>{i.label}</span><div className="track"><div className="bar" style={{ width: `${Math.max(1.5, (Math.abs(i.valeur) / mx) * 100)}%`, background: couleur }} /></div><b>{nf(i.valeur)}</b>
        </div>
      ))}
    </div>
  );
}

export function Histo({ bins }: { bins: { de: number; a: number; n: number }[] }) {
  const mx = Math.max(...bins.map((b) => b.n), 1);
  return (
    <div className="histo chart" data-titre="Distribution" role="img" aria-label="Histogramme">
      {bins.map((b, i) => <div key={i} className="hcol" title={`${nf(b.de)} → ${nf(b.a)} : ${b.n}`}><div style={{ height: `${(b.n / mx) * 100}%` }} /></div>)}
    </div>
  );
}

// ---------------------------------------------------------------- Export des graphiques
function svgVersCanvas(svg: SVGSVGElement, echelle = 2): Promise<HTMLCanvasElement> {
  return new Promise((res, rej) => {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const vb = svg.viewBox.baseVal;
    clone.setAttribute("width", String(vb.width)); clone.setAttribute("height", String(vb.height));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = vb.width * echelle; c.height = vb.height * echelle;
      const g = c.getContext("2d")!; g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); res(c);
    };
    img.onerror = () => rej(new Error("Rendu du graphique impossible"));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(clone));
  });
}
export async function graphiqueEnPng(conteneur: HTMLElement): Promise<string | null> {
  const svg = conteneur.querySelector("svg");
  return svg ? (await svgVersCanvas(svg as SVGSVGElement)).toDataURL("image/png") : null;
}
export async function exporterGraphique(conteneur: HTMLElement, nom: string) {
  const url = await graphiqueEnPng(conteneur);
  if (!url) return;
  const a = document.createElement("a"); a.href = url; a.download = `${nom}.png`; a.click();
}
