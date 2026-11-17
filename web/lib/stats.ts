// Calculs déterministes DataPilot : statistiques, qualité, séries temporelles, prévision, anomalies.
// Aucun LLM ici : tout est reproductible et traçable.
import { colType, type Action, type Cell, type Row, type Table } from "./data";

export const isEmpty = (v: Cell) => v === null || v === "" || (typeof v === "number" && Number.isNaN(v));
export const r3 = (n: number) => Math.round(n * 1000) / 1000;
export const r1 = (n: number) => Math.round(n * 10) / 10;

export const PII_RE = /(^|[_\s])(nom|prenom|prénom|name|email|e-mail|mail|tel|telephone|téléphone|phone|adresse|address|iban|cin|passport|passeport|secu|sécu|ssn)([_\s]|$)/i;
export const estSensible = (col: string) => PII_RE.test(col);

export const nums = (t: Table, c: string) => t.rows.map((r) => r[c]).filter((v): v is number => typeof v === "number");
const quant = (s: number[], q: number) => {
  if (!s.length) return NaN;
  const pos = (s.length - 1) * q;
  const b = Math.floor(pos);
  return s[b] + (s[Math.min(b + 1, s.length - 1)] - s[b]) * (pos - b);
};

export type Desc = { colonne: string; n: number; manquantes: number; moyenne: number; ecartType: number; min: number; q25: number; mediane: number; q75: number; max: number };
export function decrire(t: Table, c: string): Desc {
  const v = nums(t, c).sort((a, b) => a - b);
  const mean = v.reduce((s, x) => s + x, 0) / (v.length || 1);
  const sd = Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(v.length - 1, 1));
  return {
    colonne: c, n: v.length, manquantes: t.rows.length - v.length, moyenne: r3(mean), ecartType: r3(sd),
    min: r3(v[0]), q25: r3(quant(v, 0.25)), mediane: r3(quant(v, 0.5)), q75: r3(quant(v, 0.75)), max: r3(v[v.length - 1]),
  };
}

export function histogramme(t: Table, c: string, bins = 12) {
  const v = nums(t, c);
  if (!v.length) return [];
  const mn = Math.min(...v), mx = Math.max(...v);
  const w = (mx - mn) / bins || 1;
  const out = Array.from({ length: bins }, (_, i) => ({ de: r3(mn + i * w), a: r3(mn + (i + 1) * w), n: 0 }));
  v.forEach((x) => { out[Math.min(bins - 1, Math.floor((x - mn) / w))].n++; });
  return out;
}

export function pearson(a: number[], b: number[]) {
  const n = a.length;
  if (n < 3) return NaN;
  const ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : NaN;
}

export function correlations(t: Table, cols: string[]) {
  const out: { a: string; b: string; r: number; n: number }[] = [];
  for (let i = 0; i < cols.length; i++)
    for (let j = i + 1; j < cols.length; j++) {
      const x: number[] = [], y: number[] = [];
      t.rows.forEach((r) => { if (typeof r[cols[i]] === "number" && typeof r[cols[j]] === "number") { x.push(r[cols[i]] as number); y.push(r[cols[j]] as number); } });
      const r = pearson(x, y);
      if (!Number.isNaN(r)) out.push({ a: cols[i], b: cols[j], r: r3(r), n: x.length });
    }
  return out.sort((p, q) => Math.abs(q.r) - Math.abs(p.r));
}

// ---------------------------------------------------------------- Détection des colonnes
export type Cols = { dateCol: string | null; numCols: string[]; catCols: string[]; target: string | null; regionCol: string | null; produitCol: string | null };
export function detecterColonnes(t: Table): Cols {
  const dateCol =
    t.columns.find((c) => colType(t, c) === "date") ??
    t.columns.find((c) => /date|mois|month|periode|période/i.test(c) && t.rows.slice(0, 20).every((r) => isEmpty(r[c]) || monthKey(r[c]))) ?? null;
  const numCols = t.columns.filter((c) => colType(t, c) === "number" && !estSensible(c));
  const catCols = t.columns.filter((c) => c !== dateCol && colType(t, c) === "string" && !estSensible(c) && (() => { const u = new Set(t.rows.map((r) => r[c])).size; return u >= 2 && u <= 30; })());
  const target = numCols.find((c) => /vente|ventes|^ca$|revenue|montant|total|sales|chiffre/i.test(c)) ?? numCols[numCols.length - 1] ?? null;
  const regionCol = catCols.find((c) => /region|région|zone|ville|pays|province/i.test(c)) ?? null;
  const produitCol = catCols.find((c) => /produit|categorie|catégorie|product|cat/i.test(c)) ?? null;
  return { dateCol, numCols, catCols, target, regionCol, produitCol };
}

export function monthKey(v: Cell): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return null;
  const s = String(v).trim();
  const m = s.match(/^(\d{4})-(\d{2})/);
  if (m && +m[2] >= 1 && +m[2] <= 12) return `${m[1]}-${m[2]}`;
  const fr = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (fr) return `${fr[3]}-${fr[2].padStart(2, "0")}`;
  return null;
}

// ---------------------------------------------------------------- Filtres globaux
export type Filtres = { from?: string; to?: string; cats: Record<string, string> };
export const filtresVides: Filtres = { cats: {} };
export function appliquerFiltres(t: Table, f: Filtres, dateCol: string | null): Table {
  const actifs = Object.entries(f.cats).filter(([, v]) => v);
  if (!f.from && !f.to && !actifs.length) return t;
  const rows = t.rows.filter((r) => {
    if (dateCol && (f.from || f.to)) {
      const m = monthKey(r[dateCol]);
      if (!m) return false;
      if (f.from && m < f.from) return false;
      if (f.to && m > f.to) return false;
    }
    return actifs.every(([c, v]) => String(r[c]) === v);
  });
  return { columns: t.columns, rows };
}
export const valeursDistinctes = (t: Table, c: string) => [...new Set(t.rows.map((r) => r[c]).filter((v) => !isEmpty(v)).map(String))].sort();

export function resumeFiltres(f: Filtres) {
  const p: string[] = [];
  if (f.from || f.to) p.push(`période ${f.from ?? "début"} → ${f.to ?? "fin"}`);
  Object.entries(f.cats).forEach(([c, v]) => v && p.push(`${c} = ${v}`));
  return p.length ? p.join(" ; ") : "aucun filtre (toutes les données)";
}

// ---------------------------------------------------------------- Agrégations
export type Groupe = { cle: string; somme: number; moyenne: number; n: number; part: number };
export function grouper(t: Table, catCol: string, numCol: string): Groupe[] {
  const m = new Map<string, { s: number; n: number }>();
  t.rows.forEach((r) => {
    const v = r[numCol];
    if (typeof v !== "number" || isEmpty(r[catCol])) return;
    const k = String(r[catCol]);
    const o = m.get(k) ?? { s: 0, n: 0 };
    o.s += v; o.n++;
    m.set(k, o);
  });
  const total = [...m.values()].reduce((s, o) => s + o.s, 0) || 1;
  return [...m.entries()].map(([cle, o]) => ({ cle, somme: r3(o.s), moyenne: r3(o.s / o.n), n: o.n, part: r1((100 * o.s) / total) })).sort((a, b) => b.somme - a.somme);
}

export type Point = { x: string; y: number };
export function serieMensuelle(t: Table, dateCol: string, valCol: string): Point[] {
  const m = new Map<string, number>();
  t.rows.forEach((r) => {
    const k = monthKey(r[dateCol]);
    const v = r[valCol];
    if (k && typeof v === "number") m.set(k, (m.get(k) ?? 0) + v);
  });
  const keys = [...m.keys()].sort();
  if (!keys.length) return [];
  // complète les mois manquants (interpolation linéaire) pour une série régulière
  const out: Point[] = [];
  let [y, mo] = keys[0].split("-").map(Number);
  const [ye, me] = keys[keys.length - 1].split("-").map(Number);
  while (y < ye || (y === ye && mo <= me)) {
    const k = `${y}-${String(mo).padStart(2, "0")}`;
    out.push({ x: k, y: m.has(k) ? r3(m.get(k)!) : NaN });
    mo++; if (mo > 12) { mo = 1; y++; }
  }
  for (let i = 0; i < out.length; i++) {
    if (!Number.isNaN(out[i].y)) continue;
    let a = i - 1; while (a >= 0 && Number.isNaN(out[a].y)) a--;
    let b = i + 1; while (b < out.length && Number.isNaN(out[b].y)) b++;
    out[i].y = a >= 0 && b < out.length ? r3(out[a].y + ((out[b].y - out[a].y) * (i - a)) / (b - a)) : a >= 0 ? out[a].y : out[b].y;
  }
  return out;
}
export const moisSuivant = (k: string, h: number) => {
  let [y, m] = k.split("-").map(Number);
  m += h; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12) + 1;
  return `${y}-${String(m).padStart(2, "0")}`;
};
export const variationPct = (serie: Point[], fenetre = 3) => {
  if (serie.length < fenetre * 2) return null;
  const s = (a: Point[]) => a.reduce((x, p) => x + p.y, 0);
  const rec = s(serie.slice(-fenetre)), prec = s(serie.slice(-fenetre * 2, -fenetre));
  return prec ? r1((100 * (rec - prec)) / Math.abs(prec)) : null;
};

// ---------------------------------------------------------------- Prévision (Holt, lissage exponentiel double)
export type Prevision = {
  modele: string; cible: string; horizon: number; periodeEntrainement: string; nObservations: number;
  historique: Point[]; prevues: { x: string; y: number; bas: number | null; haut: number | null }[];
  metriques: Record<string, number | string>; limites: string[]; intervalle: boolean; date: string;
};
function holtFit(y: number[], a: number, b: number) {
  let lvl = y[0], tr = y.length > 1 ? y[1] - y[0] : 0, sse = 0;
  const res: number[] = [];
  for (let i = 1; i < y.length; i++) {
    const f = lvl + tr; const e = y[i] - f; res.push(e); sse += e * e;
    const nl = a * y[i] + (1 - a) * (lvl + tr);
    tr = b * (nl - lvl) + (1 - b) * tr; lvl = nl;
  }
  return { lvl, tr, sse, res };
}
function holtBest(y: number[]) {
  let best = { a: 0.5, b: 0.1, sse: Infinity };
  for (let a = 0.1; a <= 0.95; a += 0.05) for (let b = 0.05; b <= 0.5; b += 0.05) {
    const f = holtFit(y, a, b);
    if (f.sse < best.sse) best = { a, b, sse: f.sse };
  }
  return best;
}
export function prevoir(serie: Point[], cible: string, horizon = 3): Prevision {
  const y = serie.map((p) => p.y);
  if (y.length < 6) throw new Error("Série trop courte : il faut au moins 6 périodes mensuelles pour une prévision.");
  const best = holtBest(y);
  const fit = holtFit(y, best.a, best.b);
  const sigma = Math.sqrt(fit.sse / Math.max(fit.res.length - 2, 1));
  // validation hors échantillon (backtest) sur les k dernières périodes
  const k = Math.min(3, Math.floor(y.length / 4));
  let mae: number | string = "n/d", mape: number | string = "n/d";
  if (k >= 1 && y.length - k >= 5) {
    const tr = y.slice(0, -k), te = y.slice(-k);
    const bb = holtBest(tr), ff = holtFit(tr, bb.a, bb.b);
    const pr = te.map((_, i) => ff.lvl + ff.tr * (i + 1));
    mae = r3(te.reduce((s, v, i) => s + Math.abs(v - pr[i]), 0) / k);
    mape = r1((100 * te.reduce((s, v, i) => s + Math.abs((v - pr[i]) / (v || 1)), 0)) / k);
  }
  const intervalle = y.length >= 12;
  const last = serie[serie.length - 1].x;
  const prevues = Array.from({ length: horizon }, (_, i) => {
    const h = i + 1, v = fit.lvl + fit.tr * h, w = 1.96 * sigma * Math.sqrt(h);
    return { x: moisSuivant(last, h), y: r3(v), bas: intervalle ? r3(v - w) : null, haut: intervalle ? r3(v + w) : null };
  });
  const limites = [
    "Modèle de tendance sans saisonnalité explicite : les effets saisonniers ne sont pas modélisés.",
    "La prévision suppose que la dynamique récente se poursuit (aucune variable externe, promotion ou rupture prise en compte).",
  ];
  if (!intervalle) limites.push("Moins de 12 périodes : intervalle de prévision non affiché (non justifié statistiquement).");
  else limites.push("Intervalle à 95 % approximatif (résidus supposés normaux et indépendants).");
  if (mae === "n/d") limites.push("Série trop courte pour une validation hors échantillon fiable.");
  return {
    modele: `Holt (lissage exponentiel double, α=${r3(best.a)}, β=${r3(best.b)})`, cible, horizon,
    periodeEntrainement: `${serie[0].x} → ${last}`, nObservations: y.length, historique: serie, prevues,
    metriques: { "MAE (validation)": mae, "MAPE % (validation)": mape, "Écart-type résiduel": r3(sigma), "Validation sur (périodes)": k },
    limites, intervalle, date: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------- Anomalies (IQR, calcul déterministe)
export type Anomalie = { colonne: string; nombre: number; seuilBas: number; seuilHaut: number; exemples: { ligne: number; valeur: number }[] };
export function detecterAnomalies(t: Table, cols: string[]): Anomalie[] {
  const out: Anomalie[] = [];
  for (const c of cols) {
    const v = nums(t, c).sort((a, b) => a - b);
    if (v.length < 8) continue;
    const q1 = quant(v, 0.25), q3 = quant(v, 0.75), iqr = q3 - q1;
    if (!iqr) continue;
    const lo = q1 - 1.5 * iqr, hi = q3 + 1.5 * iqr;
    const ex: { ligne: number; valeur: number }[] = [];
    t.rows.forEach((r, i) => { const x = r[c]; if (typeof x === "number" && (x < lo || x > hi)) ex.push({ ligne: i + 2, valeur: x }); });
    if (ex.length) out.push({ colonne: c, nombre: ex.length, seuilBas: r3(lo), seuilHaut: r3(hi), exemples: ex.slice(0, 5) });
  }
  return out.sort((a, b) => b.nombre - a.nombre);
}

// ---------------------------------------------------------------- Rapport qualité
export type Probleme = { id: string; type: string; colonne: string | null; gravite: "haute" | "moyenne" | "basse"; detail: string; nombre: number; correction: Action | null };
export type Qualite = { score: number; methode: string; problemes: Probleme[]; cellules: number; manquantes: number; doublons: number };
const numLike = (s: string) => /^-?\d+([.,]\d+)?$/.test(s.trim());
export function rapportQualite(t: Table): Qualite {
  const pb: Probleme[] = [];
  const nRows = t.rows.length, cellules = nRows * t.columns.length;
  let manquantes = 0, typeErr = 0, incoh = 0, aber = 0;
  const g = (p: number): "haute" | "moyenne" | "basse" => (p >= 20 ? "haute" : p >= 5 ? "moyenne" : "basse");
  for (const c of t.columns) {
    const vals = t.rows.map((r) => r[c]);
    const m = vals.filter(isEmpty).length;
    manquantes += m;
    const type = colType(t, c);
    if (m) pb.push({ id: `manq_${c}`, type: "Valeurs manquantes", colonne: c, gravite: g((100 * m) / nRows), nombre: m, detail: `${m} valeurs manquantes (${r1((100 * m) / nRows)} %)`, correction: { id: `fix_manq_${c}`, titre: `Imputer ${c}`, description: type === "number" ? "Remplacer les manquantes par la médiane" : "Remplacer les manquantes par la valeur la plus fréquente", type: type === "number" ? "imputer_mediane" : "imputer_mode", colonne: c } });
    const strs = vals.filter((v): v is string => typeof v === "string");
    if (strs.length && type === "string") {
      const nl = strs.filter(numLike).length;
      if (nl >= 0.8 * strs.length && nl < strs.length) {
        typeErr += strs.length - nl;
        pb.push({ id: `typ_${c}`, type: "Erreur de typage", colonne: c, gravite: "moyenne", nombre: strs.length - nl, detail: `Colonne majoritairement numérique mais ${strs.length - nl} valeurs non numériques`, correction: { id: `fix_typ_${c}`, titre: `Convertir ${c} en numérique`, description: "Les valeurs non convertibles deviennent vides", type: "convertir_numerique", colonne: c } });
      } else if (nl === strs.length && strs.length > 0) {
        typeErr += strs.length;
        pb.push({ id: `typ_${c}`, type: "Erreur de typage", colonne: c, gravite: "moyenne", nombre: strs.length, detail: "Nombres stockés comme du texte", correction: { id: `fix_typ_${c}`, titre: `Convertir ${c} en numérique`, description: "Convertit le texte en nombres", type: "convertir_numerique", colonne: c } });
      }
      const groupes = new Map<string, Set<string>>();
      strs.forEach((s) => { const k = s.trim().toLowerCase(); (groupes.get(k) ?? groupes.set(k, new Set()).get(k)!).add(s); });
      const incons = [...groupes.values()].filter((s) => s.size > 1);
      if (incons.length) {
        const n = incons.reduce((s, x) => s + x.size, 0);
        incoh += n;
        pb.push({ id: `fmt_${c}`, type: "Incohérence de format", colonne: c, gravite: "moyenne", nombre: n, detail: `Variantes de casse/espaces : ${incons.slice(0, 3).map((s) => [...s].join(" / ")).join(" ; ")}`, correction: { id: `fix_fmt_${c}`, titre: `Normaliser ${c}`, description: "Minuscules et espaces retirés", type: "normaliser_texte", colonne: c } });
      }
      if (/date|mois|periode|période/i.test(c)) {
        const ok = strs.filter((s) => monthKey(s)).length;
        if (ok && ok < strs.length) {
          incoh += strs.length - ok;
          pb.push({ id: `date_${c}`, type: "Incohérence de format", colonne: c, gravite: "haute", nombre: strs.length - ok, detail: `${strs.length - ok} dates dans un format différent des autres`, correction: { id: `fix_date_${c}`, titre: `Uniformiser les dates de ${c}`, description: "Conversion au format AAAA-MM-JJ", type: "convertir_date", colonne: c } });
        }
      }
    }
  }
  const doublons = (() => { const s = new Set<string>(); let n = 0; t.rows.forEach((r) => { const k = JSON.stringify(t.columns.map((c) => r[c])); s.has(k) ? n++ : s.add(k); }); return n; })();
  if (doublons) pb.push({ id: "doublons", type: "Doublons", colonne: null, gravite: g((100 * doublons) / nRows), nombre: doublons, detail: `${doublons} lignes en double`, correction: { id: "fix_doublons", titre: "Supprimer les doublons", description: "Garde la première occurrence de chaque ligne", type: "supprimer_doublons", colonne: null } });
  const vides = t.rows.filter((r) => t.columns.every((c) => isEmpty(r[c]))).length;
  if (vides) pb.push({ id: "vides", type: "Lignes vides", colonne: null, gravite: "moyenne", nombre: vides, detail: `${vides} lignes entièrement vides`, correction: { id: "fix_vides", titre: "Supprimer les lignes vides", description: "Retire les lignes sans aucune valeur", type: "supprimer_lignes_vides", colonne: null } });
  const an = detecterAnomalies(t, t.columns.filter((c) => colType(t, c) === "number"));
  an.forEach((a) => { aber += a.nombre; pb.push({ id: `aber_${a.colonne}`, type: "Valeur aberrante", colonne: a.colonne, gravite: "basse", nombre: a.nombre, detail: `${a.nombre} valeurs hors [${a.seuilBas} ; ${a.seuilHaut}] (méthode IQR) — à examiner, aucune correction automatique`, correction: null }); });
  const part = (n: number) => (cellules ? Math.min(1, n / cellules) : 0);
  const score = Math.max(0, Math.min(pb.some((x) => x.type !== "Valeur aberrante") ? 99 : 100, Math.round(100 * ((1 - part(manquantes)) * 0.4 + (1 - Math.min(1, doublons / Math.max(nRows, 1))) * 0.2 + (1 - part(typeErr + incoh)) * 0.2 + (1 - part(aber)) * 0.2))));
  return { score, cellules, manquantes, doublons, problemes: pb, methode: "Score = 40 % complétude (cellules renseignées) + 20 % absence de doublons + 20 % cohérence types/formats + 20 % absence de valeurs aberrantes (IQR 1,5)." };
}
