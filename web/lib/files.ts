// Lecture (CSV / XLSX) et exports (Excel, PowerPoint) — côté navigateur.
import type { Cell, ModelResult, Row, Table } from "./data";

function cleanTable(columns: string[], rows: Row[]): Table {
  return { columns, rows };
}

export async function lireFichier(file: File): Promise<Table> {
  const nom = file.name.toLowerCase();
  if (nom.endsWith(".csv")) {
    const Papa = (await import("papaparse")).default;
    const texte = (await file.text()).replace(/^﻿/, "");
    const res = Papa.parse<Row>(texte, { header: true, dynamicTyping: true, skipEmptyLines: true });
    const columns = res.meta.fields ?? [];
    const rows = res.data.map((r) => {
      const o: Row = {};
      for (const c of columns) o[c] = r[c] === undefined || r[c] === "" ? null : (r[c] as Cell);
      return o;
    });
    return cleanTable(columns, rows);
  }
  if (nom.endsWith(".json")) {
    let j: unknown;
    try { j = JSON.parse((await file.text()).replace(/^﻿/, "")); } catch { throw new Error("JSON invalide."); }
    const arr = Array.isArray(j) ? j : j && typeof j === "object" ? Object.values(j as object).find(Array.isArray) : null;
    if (!Array.isArray(arr) || !arr.length || typeof arr[0] !== "object") throw new Error("Le JSON doit contenir un tableau d'objets.");
    const columns = [...new Set(arr.slice(0, 500).flatMap((o) => Object.keys(o as object)))];
    const rows = arr.map((o) => {
      const r: Row = {};
      for (const c of columns) { const v = (o as Record<string, unknown>)[c]; r[c] = v === undefined || v === null || v === "" ? null : typeof v === "number" || typeof v === "string" ? v : JSON.stringify(v); }
      return r;
    });
    return cleanTable(columns, rows);
  }
  if (nom.endsWith(".xlsx")) {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const ws = wb.worksheets[0];
    if (!ws) throw new Error("Classeur vide");
    const columns: string[] = [];
    ws.getRow(1).eachCell({ includeEmpty: false }, (cell, n) => {
      columns[n - 1] = String(cell.value ?? `col${n}`);
    });
    const rows: Row[] = [];
    ws.eachRow((row, i) => {
      if (i === 1) return;
      const o: Row = {};
      columns.forEach((c, k) => {
        let v = row.getCell(k + 1).value as unknown;
        if (v instanceof Date) v = v.toISOString().slice(0, 10);
        else if (v && typeof v === "object") v = (v as { result?: unknown; text?: unknown }).result ?? (v as { text?: unknown }).text ?? null;
        o[c] = v === undefined || v === "" ? null : (v as Cell);
      });
      rows.push(o);
    });
    return cleanTable(columns, rows);
  }
  throw new Error("Format non pris en charge : utilisez .csv, .xlsx ou .json");
}

function telecharger(blob: Blob, nom: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function exportExcel(table: Table, journal: string[], predictions: Table | null, extras: { nom: string; t: Table }[] = []) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const feuille = (nom: string, t: Table) => {
    const ws = wb.addWorksheet(nom);
    ws.addRow(t.columns).font = { bold: true };
    t.rows.forEach((r) => ws.addRow(t.columns.map((c) => r[c])));
  };
  feuille("Donnees", table);
  feuille("Journal", {
    columns: ["Transformation"],
    rows: (journal.length ? journal : ["Aucune transformation appliquée"]).map((j) => ({ Transformation: j })),
  });
  if (predictions) feuille("Predictions", predictions);
  extras.forEach((e) => feuille(e.nom, e.t));
  const buf = await wb.xlsx.writeBuffer();
  telecharger(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    "datapilot_export.xlsx",
  );
}

export async function exportPptx(
  titre: string,
  objectif: string,
  insights: string,
  interpretation: string | null,
  modele: ModelResult | null,
) {
  const PptxGenJS = (await import("pptxgenjs")).default;
  const pres = new PptxGenJS();
  const lignes = (txt: string) =>
    txt
      .split("\n")
      .map((l) => l.replace(/^[\s\-•*#>]+/, "").replace(/\*\*/g, "").trim())
      .filter(Boolean);
  const slide = (t: string, contenu: string[]) => {
    const s = pres.addSlide();
    s.addText(t, { x: 0.5, y: 0.3, w: 9, h: 0.8, fontSize: 28, bold: true, color: "1F3A5F" });
    s.addText(
      contenu.map((c) => ({ text: c, options: { bullet: true, breakLine: true } })),
      { x: 0.5, y: 1.2, w: 9, h: 4.2, fontSize: 14, valign: "top", fit: "shrink" },
    );
  };
  const decoupe = (t: string, txt: string) => {
    const l = lignes(txt);
    if (l.length <= 9) return slide(t, l);
    const m = Math.ceil(l.length / 2);
    slide(`${t} (1/2)`, l.slice(0, m));
    slide(`${t} (2/2)`, l.slice(m));
  };

  const s0 = pres.addSlide();
  s0.addText(titre || "Analyse de données", { x: 0.5, y: 2, w: 9, h: 1.2, fontSize: 36, bold: true, color: "1F3A5F" });
  s0.addText(`DataPilot — ${new Date().toLocaleDateString("fr-FR")}`, { x: 0.5, y: 3.3, w: 9, h: 0.6, fontSize: 18 });
  if (objectif) slide("Objectif de l'analyse", lignes(objectif));
  if (insights) decoupe("Insights clés", insights);
  if (modele) slide("Performance du modèle prédictif", Object.entries(modele.metriques).map(([k, v]) => `${k} : ${v}`));
  if (interpretation) decoupe("Interprétation et recommandations", interpretation);
  const blob = (await pres.write({ outputType: "blob" })) as Blob;
  telecharger(blob, "datapilot_presentation.pptx");
}
