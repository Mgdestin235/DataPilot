"""DataPilot — Application desktop d'analyse de données assistée par Claude.

Pipeline : Excel/CSV -> Analyse IA -> Nettoyage validé -> Prédiction supervisée
-> Export Excel (Power BI) + PowerPoint.

Le data scientist valide chaque étape : Claude propose, l'humain décide.
"""

import os

import pandas as pd
import streamlit as st

import claude_client as cc
import export
import pipeline

st.set_page_config(page_title="DataPilot", page_icon="📊", layout="wide")

# ---------------------------------------------------------------- État global
for key, default in {
    "df": None,
    "df_propre": None,
    "journal": [],
    "insights": None,
    "actions_proposees": None,
    "resultat_modele": None,
    "interpretation": None,
    "chat_historique": [],
    "objectif": "",
}.items():
    if key not in st.session_state:
        st.session_state[key] = default

# ---------------------------------------------------------------- Barre latérale
with st.sidebar:
    st.title("📊 DataPilot")
    st.caption("Claude propose — vous validez.")

    api_key = st.text_input(
        "Clé API Anthropic",
        type="password",
        value=os.environ.get("ANTHROPIC_API_KEY", ""),
        help="Obtenez une clé sur platform.claude.com",
    )
    st.session_state.objectif = st.text_area(
        "Objectif métier",
        value=st.session_state.objectif,
        placeholder="Ex. : prédire les ventes du prochain trimestre",
    )

    fichier = st.file_uploader("Fichier de données", type=["xlsx", "xls", "csv"])

    chemin_demo = os.path.join(os.path.dirname(__file__), "demo_ventes.csv")
    if fichier is None and os.path.exists(chemin_demo):
        if st.button("📁 Charger le jeu de démonstration"):
            st.session_state.df = pd.read_csv(chemin_demo)
            st.session_state.df_propre = None
            st.session_state.journal = []
            st.session_state.insights = None
            st.session_state.actions_proposees = None
            st.session_state.resultat_modele = None
            st.session_state.interpretation = None
            st.session_state.chat_historique = []
    if fichier is not None:
        try:
            if fichier.name.lower().endswith(".csv"):
                df_charge = pd.read_csv(fichier)
            else:
                df_charge = pd.read_excel(fichier)
            if st.session_state.df is None or not df_charge.equals(st.session_state.df):
                st.session_state.df = df_charge
                st.session_state.df_propre = None
                st.session_state.journal = []
                st.session_state.insights = None
                st.session_state.actions_proposees = None
                st.session_state.resultat_modele = None
                st.session_state.interpretation = None
                st.session_state.chat_historique = []
            st.success(f"{df_charge.shape[0]} lignes × {df_charge.shape[1]} colonnes")
        except Exception as e:
            st.error(f"Lecture impossible : {e}")


def df_actif() -> pd.DataFrame | None:
    return st.session_state.df_propre if st.session_state.df_propre is not None else st.session_state.df


def client_ou_stop():
    if not api_key:
        st.warning("Entrez votre clé API Anthropic dans la barre latérale.")
        st.stop()
    return cc.get_client(api_key)


# ---------------------------------------------------------------- Contenu principal
if st.session_state.df is None:
    st.header("Bienvenue dans DataPilot")
    st.markdown(
        """
**Votre pipeline d'analyse de données, supervisé par vous, assisté par Claude.**

1. **Chargez** un fichier Excel ou CSV (barre latérale)
2. **Explorez** le diagnostic qualité automatique
3. **Analysez** avec Claude : insights orientés décision
4. **Nettoyez** : Claude propose, vous cochez ce que vous validez
5. **Prédisez** : modèle entraîné localement, interprété par Claude
6. **Exportez** : Excel structuré pour Power BI + présentation PowerPoint
        """
    )
    st.stop()

onglets = st.tabs(["🔍 Diagnostic", "🤖 Analyse IA", "🧹 Nettoyage", "📈 Prédiction", "💬 Chat", "📤 Exports"])

# ---------------------------------------------------------------- 1. Diagnostic
with onglets[0]:
    df = df_actif()
    source = "données nettoyées" if st.session_state.df_propre is not None else "données brutes"
    st.subheader(f"Diagnostic qualité ({source})")
    c1, c2, c3, c4 = st.columns(4)
    c1.metric("Lignes", df.shape[0])
    c2.metric("Colonnes", df.shape[1])
    c3.metric("Valeurs manquantes", int(df.isna().sum().sum()))
    c4.metric("Doublons", int(df.duplicated().sum()))
    st.dataframe(pipeline.profil(df), use_container_width=True)
    st.subheader("Aperçu")
    st.dataframe(df.head(50), use_container_width=True)

# ---------------------------------------------------------------- 2. Analyse IA
with onglets[1]:
    st.subheader("Analyse exploratoire par Claude")
    if st.button("🤖 Lancer l'analyse", type="primary"):
        client = client_ou_stop()
        with st.spinner("Claude analyse vos données…"):
            try:
                st.session_state.insights = cc.analyser(client, df_actif(), st.session_state.objectif)
            except Exception as e:
                st.error(f"Erreur API : {e}")
    if st.session_state.insights:
        st.markdown(st.session_state.insights)

# ---------------------------------------------------------------- 3. Nettoyage
with onglets[2]:
    st.subheader("Nettoyage supervisé")
    st.caption("Claude propose des actions ; seules celles que vous cochez seront appliquées.")

    if st.button("🤖 Proposer des actions de nettoyage"):
        client = client_ou_stop()
        with st.spinner("Claude examine la qualité des données…"):
            try:
                st.session_state.actions_proposees = cc.proposer_nettoyage(client, st.session_state.df)
            except Exception as e:
                st.error(f"Erreur API : {e}")

    if st.session_state.actions_proposees:
        validees = []
        for a in st.session_state.actions_proposees:
            label = f"**{a['titre']}** — {a['description']}"
            if st.checkbox(label, key=f"act_{a['id']}"):
                validees.append(a)
        if st.button(f"✅ Appliquer les {len(validees)} actions validées", disabled=not validees):
            df_propre, journal = pipeline.appliquer_actions(st.session_state.df, validees)
            st.session_state.df_propre = df_propre
            st.session_state.journal = journal
            st.success("Nettoyage appliqué. Les onglets utilisent maintenant les données nettoyées.")

    if st.session_state.journal:
        st.subheader("Journal des transformations")
        for ligne in st.session_state.journal:
            st.write("•", ligne)

# ---------------------------------------------------------------- 4. Prédiction
with onglets[3]:
    st.subheader("Modélisation prédictive (locale) + interprétation Claude")
    df = df_actif()
    cible = st.selectbox("Variable à prédire (cible)", options=list(df.columns))
    features = st.multiselect(
        "Variables explicatives",
        options=[c for c in df.columns if c != cible],
        default=[c for c in df.columns if c != cible][:8],
    )
    if st.button("📈 Entraîner le modèle", type="primary", disabled=not features):
        with st.spinner("Entraînement RandomForest en local…"):
            try:
                st.session_state.resultat_modele = pipeline.entrainer(df, cible, features)
                st.session_state.resultat_modele["cible"] = cible
                st.session_state.interpretation = None
            except Exception as e:
                st.error(f"Erreur d'entraînement : {e}")

    res = st.session_state.resultat_modele
    if res:
        st.subheader("Métriques de performance")
        cols = st.columns(len(res["metriques"]))
        for col, (k, v) in zip(cols, res["metriques"].items()):
            col.metric(k, v)
        st.subheader("Importance des variables")
        st.bar_chart(res["importances"].set_index("Variable"))
        st.subheader("Prédictions (aperçu)")
        st.dataframe(res["predictions"].head(30), use_container_width=True)

        if st.button("🤖 Faire interpréter par Claude"):
            client = client_ou_stop()
            with st.spinner("Claude interprète le modèle…"):
                try:
                    st.session_state.interpretation = cc.interpreter_modele(
                        client, pipeline.resume_pour_claude(res, res["cible"]), st.session_state.objectif
                    )
                except Exception as e:
                    st.error(f"Erreur API : {e}")
        if st.session_state.interpretation:
            st.markdown(st.session_state.interpretation)

# ---------------------------------------------------------------- 5. Chat
with onglets[4]:
    st.subheader("Discuter avec Claude à propos de vos données")
    for msg in st.session_state.chat_historique:
        with st.chat_message("user" if msg["role"] == "user" else "assistant"):
            st.markdown(msg["content"])
    question = st.chat_input("Posez une question sur vos données…")
    if question:
        client = client_ou_stop()
        with st.chat_message("user"):
            st.markdown(question)
        with st.chat_message("assistant"):
            with st.spinner("Claude réfléchit…"):
                try:
                    reponse = cc.chat(client, df_actif(), st.session_state.chat_historique, question)
                except Exception as e:
                    reponse = f"Erreur API : {e}"
            st.markdown(reponse)
        st.session_state.chat_historique.append({"role": "user", "content": question})
        st.session_state.chat_historique.append({"role": "assistant", "content": reponse})

# ---------------------------------------------------------------- 6. Exports
with onglets[5]:
    st.subheader("Exports")
    df = df_actif()

    st.markdown("**1. Excel structuré (à importer dans Power BI)**")
    predictions = st.session_state.resultat_modele["predictions"] if st.session_state.resultat_modele else None
    st.download_button(
        "⬇️ Télécharger le classeur Excel",
        data=export.export_excel(df, st.session_state.journal, predictions),
        file_name="datapilot_export.xlsx",
        mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    st.caption("Onglets : Donnees (table propre), Journal (transformations), Predictions (si modèle entraîné).")

    st.markdown("**2. Présentation PowerPoint**")
    titre_projet = st.text_input("Titre de la présentation", value="Analyse de données")
    if st.session_state.insights is None:
        st.info("Lancez d'abord l'Analyse IA pour enrichir la présentation.")
    st.download_button(
        "⬇️ Générer et télécharger le PowerPoint",
        data=export.export_pptx(
            titre_projet,
            st.session_state.objectif,
            st.session_state.insights or "",
            st.session_state.interpretation,
            st.session_state.resultat_modele["metriques"] if st.session_state.resultat_modele else None,
        ),
        file_name="datapilot_presentation.pptx",
        mime="application/vnd.openxmlformats-officedocument.presentationml.presentation",
    )
