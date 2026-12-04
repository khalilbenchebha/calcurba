import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../api";
import AICommentaryPanel from "./AICommentaryPanel";
import type { AICommentary, ScenarioDetail, ScenarioSummary } from "../types";

interface Props {
  scenarios: ScenarioSummary[];
  aiConfigured: boolean;
  aiModel: string | null;
}

interface ChatMsg {
  role: "user" | "assistant";
  content: string;
}

export default function AssistantView({ scenarios, aiConfigured, aiModel }: Props) {
  const [selectedId, setSelectedId] = useState<string>("");
  const [commentary, setCommentary] = useState<AICommentary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, chatLoading]);

  useEffect(() => {
    setCommentary(null);
    setError(null);
    setMessages([]);
    setChatError(null);
  }, [selectedId]);

  const selected = scenarios.find((s) => s.id === selectedId) ?? null;

  const generate = async () => {
    if (!selectedId) {
      setError("Sélectionnez un projet pour générer la lecture.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const detail = await apiFetch<ScenarioDetail>(`/api/scenarios/${selectedId}/explain`, { method: "POST" });
      setCommentary(detail.commentary);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Génération impossible.");
    } finally {
      setLoading(false);
    }
  };

  const send = async () => {
    const text = input.trim();
    if (!text || chatLoading) return;
    const next: ChatMsg[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setInput("");
    setChatLoading(true);
    setChatError(null);
    try {
      const res = await apiFetch<{ reply: string }>("/api/chat", {
        method: "POST",
        body: JSON.stringify({
          messages: next.map((m) => ({ role: m.role, content: m.content })),
          scenario_id: selectedId || null,
        }),
      });
      setMessages((prev) => [...prev, { role: "assistant", content: res.reply }]);
    } catch (e) {
      setChatError(e instanceof Error ? e.message : "Erreur lors de la discussion.");
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-xl font-semibold text-ink-900">Assistant IA Urbanisme</h1>
        <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
          Sélectionnez un projet : la lecture pédagogique et la discussion utiliseront le même contexte.
        </p>
      </div>

      <div className="card p-4">
        <label className="block">
          <span className="field-label">Projet sélectionné</span>
          <select className="field max-w-md" value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
            <option value="">Choisir un projet...</option>
            {scenarios.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        {selected ? (
          <p className="mt-2 text-[11px] text-ink-500">
            Contexte : {selected.name} — {selected.site_area_m2.toLocaleString("fr-FR")} m², logements planifiés {selected.metrics.dwellings_planned?.value ?? "—"}.
          </p>
        ) : null}
      </div>

      <AICommentaryPanel
        commentary={commentary}
        loading={loading}
        aiConfigured={aiConfigured}
        aiModel={aiModel}
        onGenerate={() => void generate()}
        error={error}
      />

      <div className="card p-4">
        <h2 className="section-title">Discussion avec l’assistant</h2>
        <p className="mt-1 text-[11px] text-ink-400">La discussion utilise le même projet sélectionné.</p>

        <div className="mt-4 flex min-h-[320px] flex-col">
          <div className="flex-1 space-y-3 overflow-y-auto pr-1">
            {messages.length === 0 ? (
              <p className="text-[11px] text-ink-400">Posez une question sur le projet sélectionné ou sur l’urbanisme.</p>
            ) : null}
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-lg px-3 py-2 text-[12px] leading-relaxed whitespace-pre-wrap ${m.role === "user" ? "bg-ink-900 text-white" : "bg-paper-100 text-ink-800 border border-paper-300"}`}>
                  {m.content}
                </div>
              </div>
            ))}
            {chatLoading ? <p className="text-[11px] text-ink-400">L’assistant écrit...</p> : null}
            <div ref={endRef} />
          </div>
          {chatError ? <p className="mt-2 text-[11px] text-red-700">{chatError}</p> : null}
          <div className="mt-3 flex gap-2 border-t border-paper-200 pt-3">
            <input
              className="field flex-1"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Votre question..."
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
            />
            <button type="button" className="btn-primary text-xs" onClick={() => void send()} disabled={chatLoading || !input.trim()}>
              Envoyer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}