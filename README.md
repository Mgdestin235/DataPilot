# 📊 DataPilot — MVP

Application desktop d'analyse de données et de prédiction, connectée à Claude (Anthropic).
**Principe : Claude propose, le data scientist valide et supervise.**

## Pipeline

```
Excel / CSV  →  Diagnostic qualité  →  Analyse IA (Claude)
             →  Nettoyage supervisé (vous cochez les actions à appliquer)
             →  Prédiction (RandomForest local) + interprétation Claude
             →  Exports : Excel structuré (Power BI) + PowerPoint
```

## Installation (sur n'importe quel PC Windows)

1. Téléchargez le projet : bouton vert **Code → Download ZIP** sur GitHub
   (ou `git clone https://github.com/Mgdestin235/DataPilot.git`)
2. Décompressez le dossier où vous voulez
3. Double-cliquez sur **`install.bat`** : le script installe Python si besoin,
   toutes les dépendances, et crée un raccourci **DataPilot** sur le bureau
4. Lancez l'application depuis le raccourci du bureau

## Utilisation sur téléphone Android 📱

1. Sur le PC, lancez **`Lancer_DataPilot_Telephone.bat`** : il affiche une adresse
   et un QR code
2. Connectez le téléphone au **même Wi-Fi** que le PC, scannez le QR code
   (ou tapez l'adresse dans Chrome)
3. Menu Chrome **⋮ → « Ajouter à l'écran d'accueil »** : DataPilot s'installe
   comme une application avec sa propre icône

## Base de données MongoDB 🗄️

L'onglet **Historique** sauvegarde vos analyses (objectif, insights, nettoyage,
métriques du modèle, interprétation) :

- **Sans configuration** : historique stocké en local (`historique_local.json`)
- **Avec MongoDB** : collez votre URI de connexion dans la barre latérale
  (champ « URI MongoDB ») ou définissez la variable d'environnement `MONGODB_URI`.
  Compatible MongoDB local (`mongodb://localhost:27017`) et MongoDB Atlas cloud
  (`mongodb+srv://user:motdepasse@cluster.mongodb.net`). Base : `datapilot`,
  collection : `analyses`.

## Lancement

1. Double-cliquez sur `Lancer_DataPilot.bat` (ou le raccourci bureau)
2. L'application s'ouvre dans votre navigateur (http://localhost:8501)
3. Entrez votre clé API Anthropic dans la barre latérale
   (ou définissez la variable d'environnement `ANTHROPIC_API_KEY`)

## Connexion aux logiciels

| Logiciel | Intégration |
|---|---|
| **Excel** | Import direct .xlsx/.csv ; export d'un classeur propre (Donnees / Journal / Predictions) |
| **Power BI** | Importez le fichier `datapilot_export.xlsx` : tables prêtes à modéliser |
| **PowerPoint** | Génération automatique d'une présentation .pptx avec insights et recommandations |
| **Claude** | Analyse, propositions de nettoyage, interprétation des modèles, chat |

## Supervision (rôle du data scientist)

- Les actions de nettoyage proposées par Claude ne sont appliquées **que si vous les cochez**
- Le journal des transformations trace chaque modification
- Le modèle prédictif est entraîné **localement** (scikit-learn) — vos données ne quittent
  pas la machine ; seuls un résumé statistique et un échantillon (15 lignes) sont envoyés à Claude
- Vous choisissez la cible et les variables du modèle

## Fichiers

- `app.py` — interface Streamlit (6 onglets)
- `claude_client.py` — appels à l'API Claude (modèle : claude-opus-4-8)
- `pipeline.py` — profilage, nettoyage, modélisation (local)
- `export.py` — génération Excel et PowerPoint
