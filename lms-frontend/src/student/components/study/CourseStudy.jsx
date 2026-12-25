import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import studyApi from "../../../utils/studyApi";
import { formatDateTime } from "../../../utils/formatTime";
import Flashcards from "./Flashcards";
import Practice from "./Practice";

const primary = "px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60";
const secondary = "px-5 py-2.5 rounded-xl text-sm font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-60";

/**
 * Flashcards and practice questions of a course.
 * @param {string|null} initialCards - open the cards of this lesson right away, or "all"
 */
const CourseStudy = ({ courseId, initialCards = null, onOpenSource }) => {
  const [lessons, setLessons] = useState(null);
  const [practice, setPractice] = useState(null);
  const [cardsOf, setCardsOf] = useState(initialCards);
  const [openSet, setOpenSet] = useState(null);
  const [writing, setWriting] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      Promise.all([studyApi.cardLessons(courseId), studyApi.practice(courseId)])
        .then(([cards, overview]) => {
          setLessons(cards);
          setPractice(overview);
        })
        .catch((err) => setError(err?.message || "This page could not be loaded.")),
    [courseId]
  );

  useEffect(() => {
    load();
  }, [load]);

  const startPractice = async (focus) => {
    try {
      setWriting(focus);
      setError("");
      setOpenSet(await studyApi.createPractice(courseId, focus));
    } catch (err) {
      setError(err?.message || "The questions could not be written. Please try again.");
    } finally {
      setWriting(null);
    }
  };

  const back = () => {
    setCardsOf(null);
    setOpenSet(null);
    load();
  };

  if (cardsOf) return <Flashcards courseId={courseId} contentId={cardsOf === "all" ? null : cardsOf} onDone={back} />;
  if (openSet) return <Practice practice={openSet} onDone={back} onOpenSource={onOpenSource} />;
  if (!lessons || !practice) {
    return error ? (
      <p role="alert" className="text-sm text-red-700 text-center py-12">{error}</p>
    ) : (
      <Loader2 aria-label="Loading" className="w-8 h-8 text-indigo-600 animate-spin mx-auto my-16" />
    );
  }

  const due = lessons.reduce((sum, lesson) => sum + lesson.due, 0);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <section className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Flashcards</h2>
            <p className="text-sm text-gray-500 mt-0.5">
              {lessons.length === 0
                ? "Your teacher has not published any yet."
                : due > 0
                  ? `${due} to study now`
                  : "Nothing to study right now. Cards come back just before you would forget them."}
            </p>
          </div>
          {due > 0 && <button onClick={() => setCardsOf("all")} className={primary}>Study {Math.min(due, 20)} cards</button>}
        </div>
        {lessons.length > 0 && (
          <ul className="mt-4 divide-y divide-gray-100">
            {lessons.map((lesson) => (
              <li key={lesson.contentId} className="py-3 flex items-center justify-between gap-4 text-sm">
                <span className="min-w-0">
                  <span className="block font-medium text-gray-900 truncate">{lesson.title}</span>
                  <span className="block text-xs text-gray-500">
                    {lesson.cards} {lesson.cards === 1 ? "card" : "cards"}
                    {lesson.nextAt && `, next ${formatDateTime(lesson.nextAt)}`}
                  </span>
                </span>
                {lesson.due > 0 && (
                  <button onClick={() => setCardsOf(lesson.contentId)} className="font-semibold text-indigo-700 hover:underline shrink-0">
                    Study {lesson.due}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6">
        <h2 className="text-lg font-bold text-gray-900">Practice questions</h2>
        <p className="text-sm text-gray-500 mt-0.5">New questions written for you by AI. They have no grade, and AI makes mistakes: if one looks wrong, ask your teacher.</p>
        {practice.missed.length > 0 && (
          <div className="mt-4">
            <p className="text-sm font-medium text-gray-900">You got these wrong in quizzes:</p>
            <ul className="mt-2 space-y-1.5">
              {practice.missed.slice(0, 5).map((item) => (
                <li key={item.questionText} className="text-sm text-gray-700 pl-3 border-l-2 border-amber-300">
                  {item.questionText} <span className="text-gray-500">({item.quizTitle})</span>
                </li>
              ))}
            </ul>
            {practice.missed.length > 5 && <p className="text-xs text-gray-500 mt-2">and {practice.missed.length - 5} more</p>}
          </div>
        )}
        <div className="flex flex-wrap gap-3 mt-5">
          {practice.current && <button onClick={() => setOpenSet(practice.current)} className={primary}>Continue your round</button>}
          {practice.missed.length > 0 && (
            <button onClick={() => startPractice("missed")} disabled={Boolean(writing)} className={practice.current ? secondary : primary}>
              {writing === "missed" ? "Writing questions..." : "Practise what I missed"}
            </button>
          )}
          <button
            onClick={() => startPractice("course")}
            disabled={Boolean(writing)}
            className={practice.current || practice.missed.length > 0 ? secondary : primary}
          >
            {writing === "course" ? "Writing questions..." : "Mixed questions"}
          </button>
        </div>
        {practice.openQuizzes > 0 && (
          <p className="text-xs text-gray-500 mt-4">
            Mistakes from quizzes you can still take are not listed, because practising them would give away the answers.
          </p>
        )}
      </section>
    </div>
  );
};

export default CourseStudy;
