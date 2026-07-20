"""Pipeline local DataPilot : profilage, nettoyage validé, modélisation."""

import pandas as pd
import numpy as np
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.metrics import accuracy_score, f1_score, mean_absolute_error, r2_score
from sklearn.model_selection import train_test_split


def profil(df: pd.DataFrame) -> pd.DataFrame:
    """Tableau de diagnostic qualité par colonne."""
    rows = []
    for col in df.columns:
        rows.append({
            "Colonne": col,
            "Type": str(df[col].dtype),
            "Manquantes": int(df[col].isna().sum()),
            "% Manquantes": round(100 * df[col].isna().mean(), 1),
            "Valeurs uniques": int(df[col].nunique()),
        })
    return pd.DataFrame(rows)


def appliquer_actions(df: pd.DataFrame, actions: list[dict]) -> tuple[pd.DataFrame, list[str]]:
    """Applique uniquement les actions validées par l'utilisateur. Retourne (df, journal)."""
    df = df.copy()
    journal = []
    for a in actions:
        t, col = a["type"], a.get("colonne")
        try:
            if t == "supprimer_doublons":
                avant = len(df)
                df = df.drop_duplicates()
                journal.append(f"Doublons supprimés : {avant - len(df)} lignes retirées")
            elif t == "supprimer_colonne" and col in df.columns:
                df = df.drop(columns=[col])
                journal.append(f"Colonne supprimée : {col}")
            elif t == "imputer_mediane" and col in df.columns:
                med = df[col].median()
                n = int(df[col].isna().sum())
                df[col] = df[col].fillna(med)
                journal.append(f"{col} : {n} valeurs manquantes imputées par la médiane ({med})")
            elif t == "imputer_mode" and col in df.columns:
                mode = df[col].mode()
                if len(mode):
                    n = int(df[col].isna().sum())
                    df[col] = df[col].fillna(mode[0])
                    journal.append(f"{col} : {n} valeurs manquantes imputées par le mode ({mode[0]})")
            elif t == "supprimer_lignes_vides":
                avant = len(df)
                df = df.dropna(how="all")
                journal.append(f"Lignes entièrement vides supprimées : {avant - len(df)}")
            elif t == "convertir_numerique" and col in df.columns:
                df[col] = pd.to_numeric(df[col], errors="coerce")
                journal.append(f"{col} : converti en numérique")
            elif t == "convertir_date" and col in df.columns:
                df[col] = pd.to_datetime(df[col], errors="coerce")
                journal.append(f"{col} : converti en date")
            elif t == "normaliser_texte" and col in df.columns:
                df[col] = df[col].astype(str).str.strip().str.lower()
                journal.append(f"{col} : texte normalisé (minuscules, espaces)")
        except Exception as e:
            journal.append(f"ECHEC {a['titre']} : {e}")
    return df, journal


def entrainer(df: pd.DataFrame, cible: str, features: list[str]) -> dict:
    """Entraîne un RandomForest (régression ou classification selon la cible).

    Retourne métriques, importances et prédictions sur tout le jeu de données.
    """
    data = df[features + [cible]].dropna(subset=[cible])
    X = pd.get_dummies(data[features], drop_first=True)
    X = X.fillna(X.median(numeric_only=True))
    y = data[cible]

    est_classification = (not pd.api.types.is_numeric_dtype(y)) or y.nunique() <= 10
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

    if est_classification:
        model = RandomForestClassifier(n_estimators=200, random_state=42)
        model.fit(X_train, y_train)
        pred = model.predict(X_test)
        metriques = {
            "Type": "Classification",
            "Exactitude (accuracy)": round(accuracy_score(y_test, pred), 3),
            "Score F1 (pondéré)": round(f1_score(y_test, pred, average="weighted"), 3),
        }
    else:
        model = RandomForestRegressor(n_estimators=200, random_state=42)
        model.fit(X_train, y_train)
        pred = model.predict(X_test)
        metriques = {
            "Type": "Régression",
            "R²": round(r2_score(y_test, pred), 3),
            "Erreur absolue moyenne (MAE)": round(mean_absolute_error(y_test, pred), 3),
        }

    importances = (
        pd.DataFrame({"Variable": X.columns, "Importance": model.feature_importances_})
        .sort_values("Importance", ascending=False)
        .head(10)
        .reset_index(drop=True)
    )

    predictions = data.copy()
    predictions[f"prediction_{cible}"] = model.predict(X)

    return {
        "metriques": metriques,
        "importances": importances,
        "predictions": predictions,
        "n_train": len(X_train),
        "n_test": len(X_test),
    }


def resume_pour_claude(resultat: dict, cible: str) -> str:
    """Résumé texte du modèle à envoyer à Claude pour interprétation."""
    lignes = [f"Variable cible : {cible}"]
    lignes += [f"{k} : {v}" for k, v in resultat["metriques"].items()]
    lignes.append(f"Echantillon : {resultat['n_train']} lignes d'entraînement, {resultat['n_test']} de test")
    lignes.append("Importance des variables (top 10) :")
    lignes.append(resultat["importances"].to_string(index=False))
    return "\n".join(lignes)
