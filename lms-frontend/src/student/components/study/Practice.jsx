import { useState } from "react";
import { ArrowLeft, CheckCircle, PlayCircle, XCircle } from "lucide-react";
import studyApi from "../../../utils/studyApi";
import { formatTimestamp } from "../../../utils/formatTime";

const optionStyle = (option, question, chosen) => {
  if (!chosen) return "border-slate-300 hover:border-brand-500 hover:bg-brand-50";
  if (option === question.answer) return "border-emerald-600 bg-emerald-50 text-emerald-900";
  if (option === chosen) return "border-red-500 bg-red-50 text-red-900";
  return "border-slate-200 text-slate-500";
};

/** One set of practice questions, with the answer right after each of them */
const Practice = ({ practice, onDone, onOpenSource }) => {
  const [answers, setAnswers] = useState(practice.answers);
  const [index, setIndex] = useState(() => {
    const open = practice.questions.findIndex((question) => !practice.answers[question.id]);
    return open === -1 ? practice.questions.length : open;
  });
  const [error, setError] = useState("");

  const { questions } = practice;
  const question = questions[index];
  const chosen = question && answers[question.id];
  const correct = questions.filter((item) => answers[item.id] === item.answer).length;

  const choose = (option) => {
    const next = { ...answers, [question.id]: option };
    setAnswers(next);
    setError("");
    studyApi.answerPractice(practice.id, next).catch((err) => setError(err?.message || "Your answer was not saved."));
  };

  return (
    <div className="max-w-2xl mx-auto">
      <button onClick={onDone} className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 mb-4">
        <ArrowLeft className="w-4 h-4" /> Study
      </button>
      {error && <p role="alert" className="text-sm text-red-700 mb-4">{error}</p>}
      {question ? (
        <article className="card p-8">
          <p className="text-sm text-slate-500">Question {index + 1} of {questions.length}</p>
          <h2 className="text-lg font-bold text-slate-900 mt-2 mb-5">{question.question}</h2>
          <div className="space-y-3">
            {question.options.map((option) => (
              <button
                key={option}
                onClick={() => choose(option)}
                disabled={Boolean(chosen)}
                className={`w-full text-left px-4 py-3 rounded-xl border text-sm font-medium flex items-center justify-between gap-3 ${optionStyle(option, question, chosen)}`}
              >
                {option}
                {chosen && option === question.answer && <CheckCircle aria-label="Right answer" className="w-5 h-5 text-emerald-700 shrink-0" />}
                {chosen === option && option !== question.answer && <XCircle aria-label="Your answer, wrong" className="w-5 h-5 text-red-600 shrink-0" />}
              </button>
            ))}
          </div>
          {chosen && (
            <div className="mt-6 pt-5 border-t border-slate-100" aria-live="polite">
              <p className="text-sm text-slate-800">
                <span className="font-semibold">{chosen === question.answer ? "Right." : "Not quite."}</span> {question.explanation}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-3 mt-5">
                {question.source ? (
                  <button onClick={() => onOpenSource(question.source)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">
                    <PlayCircle className="w-4 h-4" /> {question.source.title}
                    {question.source.startSeconds !== null && `, ${formatTimestamp(question.source.startSeconds)}`}
                  </button>
                ) : (
                  <span />
                )}
                <button onClick={() => setIndex(index + 1)} className="btn btn-primary">
                  {index + 1 < questions.length ? "Next question" : "Finish"}
                </button>
              </div>
            </div>
          )}
        </article>
      ) : (
        <div className="card p-10 text-center">
          <p className="text-lg font-bold text-slate-900">{correct} of {questions.length} right</p>
          <p className="text-sm text-slate-500 mt-1 mb-6">Practice has no grade. Do another round whenever you like.</p>
          <button onClick={onDone} className="btn btn-primary">
            Back to study
          </button>
        </div>
      )}
    </div>
  );
};

export default Practice;
