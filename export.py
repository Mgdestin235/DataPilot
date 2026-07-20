"""Exports DataPilot : Excel (données + journal + prédictions) et PowerPoint."""

import io
from datetime import date

import pandas as pd
from pptx import Presentation
from pptx.util import Inches, Pt


def export_excel(df: pd.DataFrame, journal: list[str], predictions: pd.DataFrame | None) -> bytes:
    """Classeur Excel prêt pour Power BI : Donnees / Journal / Predictions."""
    buffer = io.BytesIO()
    with pd.ExcelWriter(buffer, engine="xlsxwriter") as writer:
        df.to_excel(writer, sheet_name="Donnees", index=False)
        pd.DataFrame({"Transformation": journal or ["Aucune transformation appliquée"]}).to_excel(
            writer, sheet_name="Journal", index=False
        )
        if predictions is not None:
            predictions.to_excel(writer, sheet_name="Predictions", index=False)
    return buffer.getvalue()


def _slide_titre_contenu(prs: Presentation, titre: str, contenu: str):
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    slide.shapes.title.text = titre
    body = slide.placeholders[1].text_frame
    body.word_wrap = True
    premieres = True
    for ligne in contenu.split("\n"):
        ligne = ligne.strip().lstrip("-•* ").strip()
        if not ligne:
            continue
        p = body.paragraphs[0] if premieres else body.add_paragraph()
        premieres = False
        p.text = ligne
        p.font.size = Pt(16)
    return slide


def export_pptx(
    titre_projet: str,
    objectif: str,
    insights: str,
    interpretation_modele: str | None,
    metriques: dict | None,
) -> bytes:
    """Présentation PowerPoint : titre, contexte, insights, modèle, recommandations."""
    prs = Presentation()

    # Slide de titre
    slide = prs.slides.add_slide(prs.slide_layouts[0])
    slide.shapes.title.text = titre_projet or "Analyse de données"
    slide.placeholders[1].text = f"DataPilot — {date.today().strftime('%d/%m/%Y')}"

    if objectif:
        _slide_titre_contenu(prs, "Objectif de l'analyse", objectif)

    if insights:
        # Découpage grossier : un slide si court, sinon 2 slides
        if len(insights) > 1200:
            milieu = insights.find("\n", len(insights) // 2)
            _slide_titre_contenu(prs, "Insights clés (1/2)", insights[:milieu])
            _slide_titre_contenu(prs, "Insights clés (2/2)", insights[milieu:])
        else:
            _slide_titre_contenu(prs, "Insights clés", insights)

    if metriques:
        contenu = "\n".join(f"{k} : {v}" for k, v in metriques.items())
        _slide_titre_contenu(prs, "Performance du modèle prédictif", contenu)

    if interpretation_modele:
        if len(interpretation_modele) > 1200:
            milieu = interpretation_modele.find("\n", len(interpretation_modele) // 2)
            _slide_titre_contenu(prs, "Interprétation et recommandations (1/2)", interpretation_modele[:milieu])
            _slide_titre_contenu(prs, "Interprétation et recommandations (2/2)", interpretation_modele[milieu:])
        else:
            _slide_titre_contenu(prs, "Interprétation et recommandations", interpretation_modele)

    buffer = io.BytesIO()
    prs.save(buffer)
    return buffer.getvalue()
