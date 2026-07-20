"""Stockage DataPilot : historique des analyses dans MongoDB, repli JSON local.

Si une URI MongoDB est fournie (champ dans la barre latérale ou variable
d'environnement MONGODB_URI), l'historique est stocké dans la base `datapilot`,
collection `analyses`. Sinon, repli automatique sur un fichier JSON local —
l'application reste utilisable sans aucune base installée.
"""

import json
import os
import uuid
from datetime import datetime, timezone

CHEMIN_LOCAL = os.path.join(os.path.dirname(__file__), "historique_local.json")


class Stockage:
    def __init__(self, mongo_uri: str | None = None):
        self.mode = "local"
        self.erreur = None
        self._col = None
        uri = (mongo_uri or os.environ.get("MONGODB_URI", "")).strip()
        if uri:
            try:
                from pymongo import MongoClient

                client = MongoClient(uri, serverSelectionTimeoutMS=4000)
                client.admin.command("ping")
                self._col = client["datapilot"]["analyses"]
                self.mode = "mongodb"
            except Exception as e:
                self.erreur = str(e)

    # ------------------------------------------------------------- interne
    def _lire_local(self) -> list[dict]:
        if os.path.exists(CHEMIN_LOCAL):
            with open(CHEMIN_LOCAL, encoding="utf-8") as f:
                return json.load(f)
        return []

    def _ecrire_local(self, docs: list[dict]):
        with open(CHEMIN_LOCAL, "w", encoding="utf-8") as f:
            json.dump(docs, f, ensure_ascii=False, indent=2, default=str)

    # ------------------------------------------------------------- API
    def sauvegarder(self, doc: dict) -> str:
        """Enregistre une analyse. Retourne son identifiant."""
        doc = dict(doc)
        doc["_id"] = str(uuid.uuid4())
        doc["date"] = datetime.now(timezone.utc).isoformat()
        if self.mode == "mongodb":
            self._col.insert_one(doc)
        else:
            docs = self._lire_local()
            docs.append(doc)
            self._ecrire_local(docs)
        return doc["_id"]

    def lister(self, limite: int = 50) -> list[dict]:
        """Analyses sauvegardées, les plus récentes en premier."""
        if self.mode == "mongodb":
            return list(self._col.find().sort("date", -1).limit(limite))
        return sorted(self._lire_local(), key=lambda d: d.get("date", ""), reverse=True)[:limite]

    def supprimer(self, id_analyse: str):
        if self.mode == "mongodb":
            self._col.delete_one({"_id": id_analyse})
        else:
            self._ecrire_local([d for d in self._lire_local() if d.get("_id") != id_analyse])
