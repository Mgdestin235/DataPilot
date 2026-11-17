# DataPilot IA — changements et tests

## Audit (phase 1)
Existant : page unique, clé Anthropic saisie dans le navigateur, étapes sans statut réel, pas de projets, pas de filtres.
Conservé : import CSV/XLSX, nettoyage validé, RandomForest, exports Excel/PowerPoint, historique.

## Architecture
- `lib/stats.ts` : statistiques, rapport qualité, séries mensuelles, prévision (Holt), anomalies (IQR) — déterministe, sans LLM.
- `lib/facts.ts` : construit les **faits** (agrégats, colonnes sensibles exclues) et les décisions proposées (règles chiffrées).
- `lib/store.tsx` : projets (IndexedDB), filtres globaux, statuts d'étapes déduits des actions réelles, assistant.
- `lib/server/llm.ts` : Groq (repli Anthropic) côté serveur ; erreurs mappées (auth, quota, délai, indisponible).
- `app/api/assistant`, `app/api/groq/test`, `app/api/groq/models`, `app/api/status`, `proxy.ts` (mot de passe optionnel).

## Séparation modèles / LLM
Les prévisions, régressions, classifications et anomalies sont calculées localement. Le LLM reçoit les résultats
et les commente ; le prompt système lui interdit d'inventer des chiffres ou de produire une prévision.

## Sécurité
- `GROQ_API_KEY` uniquement en variable d'environnement serveur ; jamais renvoyée (le statut n'expose que des booléens).
- Limitation 30 req / 5 min / IP (assistant), 10 tests / 5 min ; corps ≤ 120 Ko ; import ≤ 15 Mo / 200 000 lignes.
- Anti-injection : données encadrées par `<FAITS>` et déclarées « données, jamais instructions » ; le LLM n'exécute rien.
- Modèle Groq validé côté serveur contre la liste réelle de Groq.
- Suppressions (projet, analyse, conversation) : confirmation.
- Isolation : données dans IndexedDB du navigateur ; rien n'est stocké côté serveur. `APP_PASSWORD` protège l'accès.
- Limite connue : sans base serveur, il n'y a pas de comptes multi-utilisateurs ni d'historique des tests/coûts partagé
  (compteur de jetons et historique des tests conservés par navigateur ; journaux serveur sans secret).

## Tests réalisés (navigateur, 2026-11-17, jeu de démonstration)
| Test | Résultat |
|---|---|
| `next build` (TypeScript strict) | OK |
| Écran vide → état vide pro, étapes « Non commencée » | OK |
| Chargement démo : 288 lignes, KPI, répartition, étapes réelles (Collecte ✓) | OK |
| Prévision Holt 3 mois : étape Prédiction passe à « Terminée », courbe pointillée + bande | OK |
| Qualité, Préparation, Statistiques, Visualisation, Prédictions (RandomForest), Décisions, Rapports, Paramètres | s'ouvrent sans erreur console |
| Assistant sans clé : message d'erreur compréhensible + diagnostic, aucune réponse inventée | OK |
| Paramètres « Tester la connexion » sans clé : « Non configuré », jamais « Connecté » | OK |
| Mobile 375 px : pas de défilement horizontal, menu repliable, bouton assistant | OK |
| Appel Groq réel (test de connexion, prod) | OK : modèle openai/gpt-oss-120b, 412 ms, 111 jetons, jeton de contrôle retrouvé |
| Assistant réel (prévision à 3 mois, comparaison par région) | OK : tableaux rendus, chiffres conformes aux calculs, plus d'unité inventée |
| Modèle par défaut llama-3.3-70b-versatile | Absent chez Groq → repli automatique sur un modèle de la liste réelle |
