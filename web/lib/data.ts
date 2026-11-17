// Logique de données DataPilot — tout s'exécute dans le navigateur.
import { RandomForestClassifier, RandomForestRegression } from "ml-random-forest";

export type Cell = string | number | null;
export type Row = Record<string, Cell>;
export type Table = { columns: string[]; rows: Row[] };

export type Action = {
  id: string;
  titre: string;
  description: string;
  type:
    | "supprimer_doublons"
    | "supprimer_colonne"
    | "imputer_mediane"
    | "imputer_mode"
    | "supprimer_lignes_vides"
    | "convertir_numerique"
    | "convertir_date"
    | "normaliser_texte";
  colonne: string | null;
};

export type ModelResult = {
  cible: string;
  metriques: Record<string, string | number>;
  importances: { variable: string; importance: number }[];
  predictions: Table;
  nTrain: number;
  nTest: number;
};

const isEmpty = (v: Cell) => v === null || v === "" || (typeof v === "number" && Number.isNaN(v));
const DATE_RE = /^\d{4}-\d{2}(-\d{2})?/;

export function colType(t: Table, col: string): "number" | "date" | "string" {
  const vals = t.rows.map((r) => r[col]).filter((v) => !isEmpty(v));
  if (!vals.length) return "string";
  if (vals.every((v) => typeof v === "number")) return "number";
  if (vals.every((v) => typeof v === "string" && DATE_RE.test(v))) return "date";
  return "string";
}

export function profil(t: Table) {
  return t.columns.map((c) => {
    const vals = t.rows.map((r) => r[c]);
    const manq = vals.filter(isEmpty).length;
    return {
      colonne: c,
      type: colType(t, c),
      manquantes: manq,
      pct: t.rows.length ? Math.round((1000 * manq) / t.rows.length) / 10 : 0,
      uniques: new Set(vals.filter((v) => !isEmpty(v))).size,
    };
  });
}

export function nbManquantes(t: Table) {
  return t.rows.reduce((s, r) => s + t.columns.filter((c) => isEmpty(r[c])).length, 0);
}

const rowKey = (t: Table, r: Row) => JSON.stringify(t.columns.map((c) => r[c]));

export function nbDoublons(t: Table) {
  const seen = new Set<string>();
  let n = 0;
  for (const r of t.rows) {
    const k = rowKey(t, r);
    if (seen.has(k)) n++;
    else seen.add(k);
  }
  return n;
}

const median = (a: number[]) => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const quantile = (s: number[], q: number) => {
  const pos = (s.length - 1) * q;
  const b = Math.floor(pos);
  return s[b] + (s[Math.min(b + 1, s.length - 1)] - s[b]) * (pos - b);
};
const fmt = (n: number) => String(Math.round(n * 1000) / 1000);

/** Résumé compact envoyé à Claude (jamais le fichier entier). */
export function contexte(t: Table, maxRows = 15): string {
  const L: string[] = [
    `Dimensions : ${t.rows.length} lignes x ${t.columns.length} colonnes`,
    "",
    "Colonnes (type, valeurs manquantes, exemples) :",
  ];
  for (const c of t.columns) {
    const vals = t.rows.map((r) => r[c]);
    const ex = vals.filter((v) => !isEmpty(v)).slice(0, 3);
    L.push(`- ${c} (${colType(t, c)}) : ${vals.filter(isEmpty).length} manquantes, ex. ${JSON.stringify(ex)}`);
  }
  L.push("", "Statistiques descriptives (colonnes numériques) :");
  const nums = t.columns.filter((c) => colType(t, c) === "number");
  if (!nums.length) L.push("(aucune colonne numérique)");
  for (const c of nums) {
    const v = t.rows.map((r) => r[c]).filter((x): x is number => typeof x === "number").sort((a, b) => a - b);
    const mean = v.reduce((s, x) => s + x, 0) / v.length;
    const sd = Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(v.length - 1, 1));
    L.push(
      `${c} : n=${v.length} moy=${fmt(mean)} std=${fmt(sd)} min=${fmt(v[0])} q25=${fmt(quantile(v, 0.25))} méd=${fmt(quantile(v, 0.5))} q75=${fmt(quantile(v, 0.75))} max=${fmt(v[v.length - 1])}`,
    );
  }
  L.push("", `Aperçu des ${maxRows} premières lignes :`);
  L.push(t.columns.join(" | "));
  for (const r of t.rows.slice(0, maxRows)) L.push(t.columns.map((c) => String(r[c] ?? "")).join(" | "));
  return L.join("\n");
}

export function appliquerActions(t: Table, actions: Action[]): { table: Table; journal: string[] } {
  let columns = [...t.columns];
  let rows = t.rows.map((r) => ({ ...r }));
  const journal: string[] = [];
  const cur = () => ({ columns, rows });
  for (const a of actions) {
    const col = a.colonne;
    try {
      if (a.type === "supprimer_doublons") {
        const seen = new Set<string>();
        const avant = rows.length;
        rows = rows.filter((r) => {
          const k = rowKey(cur(), r);
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        journal.push(`Doublons supprimés : ${avant - rows.length} lignes retirées`);
      } else if (a.type === "supprimer_lignes_vides") {
        const avant = rows.length;
        rows = rows.filter((r) => columns.some((c) => !isEmpty(r[c])));
        journal.push(`Lignes entièrement vides supprimées : ${avant - rows.length}`);
      } else if (col && columns.includes(col)) {
        if (a.type === "supprimer_colonne") {
          columns = columns.filter((c) => c !== col);
          rows.forEach((r) => delete r[col]);
          journal.push(`Colonne supprimée : ${col}`);
        } else if (a.type === "imputer_mediane") {
          const med = median(rows.map((r) => r[col]).filter((v): v is number => typeof v === "number"));
          const n = rows.filter((r) => isEmpty(r[col])).length;
          rows.forEach((r) => {
            if (isEmpty(r[col])) r[col] = med;
          });
          journal.push(`${col} : ${n} valeurs manquantes imputées par la médiane (${med})`);
        } else if (a.type === "imputer_mode") {
          const cnt = new Map<Cell, number>();
          rows.forEach((r) => !isEmpty(r[col]) && cnt.set(r[col], (cnt.get(r[col]) ?? 0) + 1));
          const mode = [...cnt.entries()].sort((x, y) => y[1] - x[1])[0]?.[0];
          if (mode !== undefined) {
            const n = rows.filter((r) => isEmpty(r[col])).length;
            rows.forEach((r) => {
              if (isEmpty(r[col])) r[col] = mode;
            });
            journal.push(`${col} : ${n} valeurs manquantes imputées par le mode (${mode})`);
          }
        } else if (a.type === "convertir_numerique") {
          rows.forEach((r) => {
            const n = typeof r[col] === "number" ? (r[col] as number) : parseFloat(String(r[col]).replace(",", "."));
            r[col] = Number.isNaN(n) ? null : n;
          });
          journal.push(`${col} : converti en numérique`);
        } else if (a.type === "convertir_date") {
          rows.forEach((r) => {
            const d = new Date(String(r[col]));
            r[col] = Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
          });
          journal.push(`${col} : converti en date`);
        } else if (a.type === "normaliser_texte") {
          rows.forEach((r) => {
            if (!isEmpty(r[col])) r[col] = String(r[col]).trim().toLowerCase();
          });
          journal.push(`${col} : texte normalisé (minuscules, espaces)`);
        }
      }
    } catch (e) {
      journal.push(`ECHEC ${a.titre} : ${(e as Error).message}`);
    }
  }
  return { table: { columns, rows }, journal };
}

// ---------------------------------------------------------------- Modèle
function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(a: T[], rnd: () => number) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function entrainer(t: Table, cible: string, features: string[]): ModelResult {
  const rnd = mulberry(42);
  const data = t.rows.filter((r) => !isEmpty(r[cible]));
  if (data.length < 20) throw new Error("Pas assez de lignes avec une cible renseignée (minimum 20).");

  // Encodage des variables : numériques (médiane si manquant) + one-hot (drop first)
  const names: string[] = [];
  const builders: ((r: Row) => number)[] = [];
  for (const f of features) {
    if (colType(t, f) === "number") {
      const med = median(data.map((r) => r[f]).filter((v): v is number => typeof v === "number"));
      names.push(f);
      builders.push((r) => (typeof r[f] === "number" ? (r[f] as number) : med));
    } else {
      const cats = [...new Set(data.map((r) => String(r[f] ?? "NA")))].sort().slice(1, 31);
      for (const c of cats) {
        names.push(`${f}=${c}`);
        builders.push((r) => (String(r[f] ?? "NA") === c ? 1 : 0));
      }
    }
  }
  const X = data.map((r) => builders.map((b) => b(r)));

  const yRaw = data.map((r) => r[cible]);
  const estClassif = colType(t, cible) !== "number" || new Set(yRaw).size <= 10;
  const classes = [...new Set(yRaw.map(String))].sort();
  const y = estClassif ? yRaw.map((v) => classes.indexOf(String(v))) : (yRaw as number[]);

  // Découpage 80/20, échantillon limité pour rester rapide dans le navigateur
  const idx = shuffle([...data.keys()], rnd).slice(0, 3000);
  const nTest = Math.max(1, Math.round(idx.length * 0.2));
  const test = idx.slice(0, nTest);
  const train = idx.slice(nTest);
  const sel = (ids: number[]) => ({ x: ids.map((i) => X[i]), y: ids.map((i) => y[i]) });
  const tr = sel(train);
  const te = sel(test);

  const opts = { nEstimators: 60, seed: 42, maxFeatures: 0.8, replacement: true };
  const model = estClassif ? new RandomForestClassifier(opts) : new RandomForestRegression(opts);
  model.train(tr.x, tr.y);

  const score = (x: number[][], yy: number[]) => {
    const p = model.predict(x);
    if (estClassif) return p.reduce((s, v, i) => s + (v === yy[i] ? 1 : 0), 0) / yy.length;
    const m = yy.reduce((s, v) => s + v, 0) / yy.length;
    const ssr = p.reduce((s, v, i) => s + (yy[i] - v) ** 2, 0);
    const sst = yy.reduce((s, v) => s + (v - m) ** 2, 0);
    return sst ? 1 - ssr / sst : 0;
  };

  const pred = model.predict(te.x);
  let metriques: Record<string, string | number>;
  if (estClassif) {
    const acc = pred.reduce((s, v, i) => s + (v === te.y[i] ? 1 : 0), 0) / te.y.length;
    // F1 pondéré
    let f1 = 0;
    for (let k = 0; k < classes.length; k++) {
      const tp = pred.filter((v, i) => v === k && te.y[i] === k).length;
      const fp = pred.filter((v, i) => v === k && te.y[i] !== k).length;
      const fn = pred.filter((v, i) => v !== k && te.y[i] === k).length;
      const sup = tp + fn;
      const f = tp ? (2 * tp) / (2 * tp + fp + fn) : 0;
      f1 += (sup / te.y.length) * f;
    }
    metriques = {
      Type: "Classification",
      "Exactitude (accuracy)": Math.round(acc * 1000) / 1000,
      "Score F1 (pondéré)": Math.round(f1 * 1000) / 1000,
    };
  } else {
    const r2 = score(te.x, te.y);
    const mae = pred.reduce((s, v, i) => s + Math.abs(te.y[i] - v), 0) / pred.length;
    metriques = {
      Type: "Régression",
      "R²": Math.round(r2 * 1000) / 1000,
      "Erreur absolue moyenne (MAE)": Math.round(mae * 1000) / 1000,
    };
  }

  // Importance par permutation (sur le jeu de test), agrégée par variable d'origine
  const base = score(te.x, te.y);
  const imp: Record<string, number> = {};
  for (let j = 0; j < names.length; j++) {
    const col = te.x.map((r) => r[j]);
    shuffle(col, rnd);
    const xp = te.x.map((r, i) => r.map((v, k) => (k === j ? col[i] : v)));
    const chute = Math.max(0, base - score(xp, te.y));
    const origine = names[j].split("=")[0];
    imp[origine] = (imp[origine] ?? 0) + chute;
  }
  const total = Object.values(imp).reduce((s, v) => s + v, 0) || 1;
  const importances = Object.entries(imp)
    .map(([variable, v]) => ({ variable, importance: Math.round((1000 * v) / total) / 1000 }))
    .sort((a, b) => b.importance - a.importance)
    .slice(0, 10);

  // Prédictions sur toutes les lignes
  const all = model.predict(X);
  const colPred = `prediction_${cible}`;
  const predRows: Row[] = data.map((r, i) => ({
    ...r,
    [colPred]: estClassif ? classes[all[i]] : Math.round(all[i] * 1000) / 1000,
  }));

  return {
    cible,
    metriques,
    importances,
    predictions: { columns: [...t.columns, colPred], rows: predRows },
    nTrain: train.length,
    nTest: test.length,
  };
}

export function resumeModele(r: ModelResult): string {
  return [
    `Variable cible : ${r.cible}`,
    ...Object.entries(r.metriques).map(([k, v]) => `${k} : ${v}`),
    `Echantillon : ${r.nTrain} lignes d'entraînement, ${r.nTest} de test`,
    "Importance des variables (permutation, top 10) :",
    ...r.importances.map((i) => `${i.variable} : ${i.importance}`),
  ].join("\n");
}
