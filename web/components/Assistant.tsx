"use client";
import { useEffect, useRef, useState } from "react";
import { Ic } from "./Icon";
import { useApp, type Msg } from "@/lib/store";
import { COMMANDES } from "@/lib/intent";
import { Md, Visuels, telecharger, useCopie } from "./Common";

function suggestions(S: ReturnType<typeof useApp>["S"]) {
  const s: string[] = [];
  if (S.prevision) s.push("Quelle est la fiabilité de cette prévision ?");
  if (S.modele) s.push("Explique l'importance des variables du modèle.");
  if (S.decisions.length) s.push("Quelle décision dois-je traiter en premier ?");
  s.push("Quelles sont les limites de ces données ?", "Quelle région ou catégorie performe le mieux ?");
  return s.slice(0, 3);
}

function Message({ m }: { m: Msg }) {
  const { ok, copier } = useCopie();
  const meta = m.meta;
  return (
    <div className={`msg ${m.role} ${meta?.erreur ? "msg-err" : ""}`}>
      {m.role === "assistant" && m.visuels && <Visuels v={m.visuels} />}
      <Md>{m.content}</Md>
      {m.role === "assistant" && !meta?.erreur && (
        <>
          {meta?.sources && <details className="src"><summary>Données et périodes utilisées</summary><div className="muted"><div>Période : {meta.periode}</div><ul>{meta.sources.map((s) => <li key={s}>{s}</li>)}</ul></div></details>}
          <div className="msg-pied">
            <span className="muted">{meta?.fournisseur} · {meta?.modele} · {meta?.latenceMs} ms{meta?.usage?.total ? ` · ${meta.usage.total} jetons` : ""}</span>
            <span className="row" style={{ gap: 4, margin: 0 }}>
              <button className="mini" onClick={() => copier(m.id, m.content)}>{ok === m.id ? "Copié" : "Copier"}</button>
              <button className="mini" onClick={() => telecharger(`# Réponse DataPilot IA\n\n${m.content}\n\n---\nPériode : ${meta?.periode}\nSources : ${meta?.sources?.join(" ; ")}\n`, "reponse-datapilot.md")}>Exporter</button>
            </span>
          </div>
        </>
      )}
    </div>
  );
}

export function Assistant({ plein = false, onClose }: { plein?: boolean; onClose?: () => void }) {
  const { S, actif, poser, chargement, interrompre, viderConversation, aller, vue, base } = useApp();
  const [q, setQ] = useState("");
  const fin = useRef<HTMLDivElement>(null);
  useEffect(() => { fin.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [S.conversation.length, chargement]);
  const envoyer = () => { const t = q.trim(); if (!t || chargement) return; setQ(""); poser(t); };
  const sansDonnees = !actif;

  return (
    <section className={`assistant ${plein ? "plein" : ""}`} aria-label="Assistant DataPilot IA">
      <div className="as-tete">
        <div className="as-avatar" aria-hidden><Ic n="sparkles" s={22} /></div>
        <div style={{ flex: 1, minWidth: 0 }}><b className="as-nom">DataPilot IA</b><div className="muted">Assistant d&apos;analyse et d&apos;aide à la décision</div></div>
        {!plein && vue !== "assistant" && <button className="mini" onClick={() => aller("assistant")} aria-label="Plein écran" title="Plein écran">⤢</button>}
        {plein && vue === "assistant" && <button className="mini" onClick={() => aller("dashboard")} aria-label="Réduire" title="Réduire">⤡</button>}
        {onClose && <button className="mini" onClick={onClose} aria-label="Masquer l'assistant" title="Masquer">—</button>}
      </div>

      <div className="as-corps">
        {S.conversation.length === 0 && (
          <div className="as-accueil">
            <p>Posez une question en français. Chaque réponse s&apos;appuie sur des <b>calculs réalisés par la plateforme</b> à partir de vos données ; l&apos;IA les explique sans inventer de chiffres.</p>
            {sansDonnees && <p className="warn">Importez d&apos;abord un jeu de données pour activer l&apos;assistant.</p>}
          </div>
        )}
        <div className="chat">{S.conversation.map((m) => <Message key={m.id} m={m} />)}</div>
        {chargement && <div className="msg assistant gen" role="status"><span className="dots"><i /><i /><i /></span> Calculs et rédaction en cours…</div>}
        <div ref={fin} />
      </div>

      <div className="as-pied">
        {!chargement && S.conversation.length === 0 && (
          <div className="cmds">{COMMANDES.map((c) => <button key={c.id} className="cmd" disabled={sansDonnees} onClick={() => poser(c.question, c.id)}><Ic n={c.icone} />{c.libelle}</button>)}</div>
        )}
        {!chargement && S.conversation.length > 0 && base && (
          <div className="sugg">{suggestions(S).map((s) => <button key={s} className="chip" onClick={() => poser(s)}>{s}</button>)}</div>
        )}
        <div className="saisie">
          <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder={sansDonnees ? "Importez des données pour discuter…" : "Posez votre question ici…"} aria-label="Votre question" disabled={sansDonnees}
            onKeyDown={(e) => e.key === "Enter" && envoyer()} />
          {chargement ? <button className="stop" onClick={interrompre} aria-label="Interrompre la génération"><Ic n="stop" m />Stop</button> : <button className="primary envoi" onClick={envoyer} disabled={!q.trim() || sansDonnees} aria-label="Envoyer">➤</button>}
        </div>
        {S.conversation.length > 0 && !chargement && <button className="lien" onClick={() => { if (confirm("Effacer l'historique de conversation de ce projet ?")) viderConversation(); }}>Effacer la conversation</button>}
      </div>
    </section>
  );
}
