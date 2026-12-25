import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import studyApi from "../../../utils/studyApi";

/**
 * One round of flashcards. A card that was not known comes back later in the same round.
 * @param {string|null} contentId - only the cards of this lesson, or of the whole course
 */
const Flashcards = ({ courseId, contentId, onDone }) => {
  const [queue, setQueue] = useState(null);
  const [total, setTotal] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    studyApi
      .cardsToStudy(courseId, contentId)
      .then((cards) => {
        setQueue(cards);
        setTotal(cards.length);
      })
      .catch((err) => setError(err?.message || "The cards could not be loaded."));
  }, [courseId, contentId]);

  const card = queue?.[0];

  const answer = useCallback(
    (knew) => {
      if (!card) return;
      setIsOpen(false);
      setQueue((cards) => (knew ? cards.slice(1) : [...cards.slice(1), card]));
      setError("");
      studyApi.reviewCard(card.id, knew).catch((err) => setError(err?.message || "Your last answer was not saved."));
    },
    [card]
  );

  useEffect(() => {
    const handleKey = (event) => {
      if (!card || event.repeat || event.target.closest?.("input, textarea, button")) return;
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        setIsOpen(true);
      } else if (isOpen && event.key === "1") answer(false);
      else if (isOpen && event.key === "2") answer(true);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [card, isOpen, answer]);

  return (
    <div className="max-w-xl mx-auto">
      <button onClick={onDone} className="inline-flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-gray-900 mb-4">
        <ArrowLeft className="w-4 h-4" /> Study
      </button>
      {error && <p role="alert" className="text-sm text-red-700 mb-4">{error}</p>}
      {!queue && !error && <Loader2 aria-label="Loading cards" className="w-8 h-8 text-indigo-600 animate-spin mx-auto my-16" />}
      {queue && !card && (
        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-10 text-center">
          <p className="text-lg font-bold text-gray-900">{total ? "Done for now" : "Nothing to study right now"}</p>
          <p className="text-sm text-gray-500 mt-1 mb-6">
            {total ? "The cards come back in a day or more, just before you would forget them." : "Your cards come back when it is time to repeat them."}
          </p>
          <button onClick={onDone} className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700">
            Back to Study
          </button>
        </div>
      )}
      {card && (
        <>
          <p className="text-sm text-gray-500 mb-3" aria-live="polite">
            {total - queue.length} of {total} done
          </p>
          <article className="bg-white rounded-3xl border border-gray-100 shadow-sm p-8 min-h-64 flex flex-col">
            <p className="text-xs font-semibold text-indigo-700">{card.lessonTitle}</p>
            <p className="text-xl font-bold text-gray-900 mt-3">{card.front}</p>
            {isOpen && <p className="text-base text-gray-800 mt-5 pt-5 border-t border-gray-100" aria-live="polite">{card.back}</p>}
          </article>
          <div className="flex gap-3 mt-5">
            {isOpen ? (
              <>
                <button onClick={() => answer(false)} className="flex-1 px-5 py-3 rounded-xl text-sm font-semibold text-gray-800 bg-white border border-gray-300 hover:bg-gray-50">
                  Not yet
                </button>
                <button onClick={() => answer(true)} className="flex-1 px-5 py-3 rounded-xl text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800">
                  I knew it
                </button>
              </>
            ) : (
              <button onClick={() => setIsOpen(true)} className="flex-1 px-5 py-3 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700">
                Show the answer
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default Flashcards;
