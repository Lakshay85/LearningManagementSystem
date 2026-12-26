import { useEffect, useState } from "react";
import { ArrowLeft, Loader2, Plus, Trash2 } from "lucide-react";
import studyApi from "../../../utils/studyApi";
import { formatTimestamp } from "../../../utils/formatTime";

const input = "w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 bg-surface focus:outline-none focus:ring-2 focus:ring-brand-500";

/** Check, correct and publish the study material of one lesson */
const MaterialEditor = ({ lesson, onBack }) => {
  const [draft, setDraft] = useState(null);
  const [isPublished, setIsPublished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  // New entries have no id yet, and the text changes while typing
  const withKeys = (material) => ({
    summary: material.summary,
    points: material.points.map((point, index) => ({ ...point, key: `p${index}` })),
    cards: material.cards.map((card) => ({ ...card, key: card.id })),
  });

  useEffect(() => {
    studyApi
      .material(lesson.contentId)
      .then((material) => {
        setDraft(withKeys(material));
        setIsPublished(Boolean(material.publishedAt));
      })
      .catch((err) => setMessage({ isError: true, text: err?.message || "The study material could not be loaded." }));
  }, [lesson.contentId]);

  const change = (list, key, values) =>
    setDraft({ ...draft, [list]: draft[list].map((item) => (item.key === key ? { ...item, ...values } : item)) });
  const remove = (list, key) => setDraft({ ...draft, [list]: draft[list].filter((item) => item.key !== key) });
  const add = (list, item) => setDraft({ ...draft, [list]: [...draft[list], { ...item, key: crypto.randomUUID() }] });

  const save = async (publish) => {
    const cards = draft.cards.filter((card) => card.front.trim() || card.back.trim());
    if (!draft.summary.trim() || cards.some((card) => !card.front.trim() || !card.back.trim())) {
      setMessage({ isError: true, text: "The summary and both sides of every card need text." });
      return;
    }
    try {
      setSaving(true);
      setMessage(null);
      const saved = await studyApi.saveMaterial(lesson.contentId, {
        summary: draft.summary,
        points: draft.points.filter((point) => point.text.trim()).map(({ text, startSeconds }) => ({ text, startSeconds })),
        cards: cards.map(({ id, front, back }) => ({ id, front, back })),
      });
      if (publish !== isPublished) await studyApi.publishMaterial(lesson.contentId, publish);
      setDraft(withKeys(saved));
      setMessage({
        text: publish === isPublished ? "Saved." : publish ? "Published. Students can study it now." : "Saved, and hidden from students.",
      });
      setIsPublished(publish);
    } catch (err) {
      setMessage({ isError: true, text: err?.message || "It could not be saved." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto">
      <button onClick={onBack} className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 mb-4">
        <ArrowLeft className="w-4 h-4" /> All lessons
      </button>
      <h1 className="text-2xl font-bold text-slate-900">{lesson.title}</h1>
      <p className="text-sm text-slate-500 mt-1 mb-6">
        {isPublished ? "Students can see this. " : "Only you can see this. "}AI makes mistakes, so please check it before students learn from it.
      </p>
      {!draft && !message && <Loader2 aria-label="Loading" className="w-8 h-8 text-emerald-600 animate-spin mx-auto my-16" />}
      {draft && (
        <div className="space-y-6">
          <section className="card p-6">
            <label htmlFor="material-summary" className="block text-sm font-semibold text-slate-800 mb-2">Summary</label>
            <textarea id="material-summary" rows={6} maxLength={5000} value={draft.summary} onChange={(event) => setDraft({ ...draft, summary: event.target.value })} className={input} />
          </section>

          <section className="card p-6">
            <h2 className="text-sm font-semibold text-slate-800 mb-3">Points to remember</h2>
            <ul className="space-y-2">
              {draft.points.map((point, index) => (
                <li key={point.key} className="flex items-center gap-2">
                  {point.startSeconds !== null && <span className="text-xs font-semibold text-brand-800 tabular-nums w-12 shrink-0">{formatTimestamp(point.startSeconds)}</span>}
                  <input aria-label={`Point ${index + 1}`} maxLength={500} value={point.text} onChange={(event) => change("points", point.key, { text: event.target.value })} className={input} />
                  <button onClick={() => remove("points", point.key)} aria-label={`Remove point ${index + 1}`} className="p-2 rounded-lg text-red-600 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>
                </li>
              ))}
            </ul>
            <button onClick={() => add("points", { text: "", startSeconds: null })} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-800 hover:underline"><Plus className="w-4 h-4" /> Add a point</button>
          </section>

          <section className="card p-6">
            <h2 className="text-sm font-semibold text-slate-800 mb-3">Flashcards ({draft.cards.length})</h2>
            <ul className="space-y-4">
              {draft.cards.map((card, index) => (
                <li key={card.key} className="flex items-start gap-2">
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <textarea aria-label={`Card ${index + 1}, question`} placeholder="Question" rows={2} maxLength={500} value={card.front} onChange={(event) => change("cards", card.key, { front: event.target.value })} className={input} />
                    <textarea aria-label={`Card ${index + 1}, answer`} placeholder="Answer" rows={2} maxLength={1000} value={card.back} onChange={(event) => change("cards", card.key, { back: event.target.value })} className={input} />
                  </div>
                  <button onClick={() => remove("cards", card.key)} aria-label={`Remove card ${index + 1}`} className="p-2 rounded-lg text-red-600 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>
                </li>
              ))}
            </ul>
            <button onClick={() => add("cards", { front: "", back: "" })} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-800 hover:underline"><Plus className="w-4 h-4" /> Add a card</button>
          </section>
        </div>
      )}
      <div className="sticky bottom-0 bg-slate-50/95 py-4 mt-6 flex flex-wrap items-center gap-3">
        {draft && (
          <>
            <button onClick={() => save(true)} disabled={saving} className="btn btn-primary">
              {isPublished ? "Save changes" : "Publish"}
            </button>
            <button onClick={() => save(false)} disabled={saving} className="btn btn-secondary">
              {isPublished ? "Hide from students" : "Save draft"}
            </button>
          </>
        )}
        {message && <p role={message.isError ? "alert" : "status"} className={`text-sm ${message.isError ? "text-red-700" : "text-brand-800"}`}>{message.text}</p>}
      </div>
    </div>
  );
};

export default MaterialEditor;
