import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Clock, Loader2, Send } from "lucide-react";
import studentApi from "../../../utils/studentApi";
import { formatCountdown } from "./quizStatus";

const SAVE_DELAY_MS = 700;
const HURRY_SECONDS = 60;
const now = () => performance.now(); // unlike the date, this cannot be changed on the device

const toList = (answers) =>
  Object.entries(answers).map(([questionId, selectedAnswer]) => ({ questionId, selectedAnswer }));

/** Answering a quiz: saves every answer as it is given, and hands in when the time is up */
const QuizAttempt = ({ quiz, attempt, onFinished, onEnded }) => {
  const [answers, setAnswers] = useState(attempt.answers);
  const [index, setIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(attempt.secondsLeft);
  const [saveState, setSaveState] = useState("saved");
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const answersRef = useRef(attempt.answers);
  const deadlineRef = useRef(null);
  const saveTimerRef = useRef(null);
  const submittingRef = useRef(false);

  const { questions } = attempt;
  const question = questions[index];
  const answered = questions.filter((q) => answers[q.id]).length;
  const timed = attempt.secondsLeft !== null;

  const submit = useCallback(async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    clearTimeout(saveTimerRef.current);
    setSubmitting(true);
    setError("");
    try {
      const res = await studentApi.submitQuiz(quiz.id, toList(answersRef.current));
      onFinished(res.data);
    } catch (err) {
      if (err?.status === 409) {
        onEnded(); // already handed in, for example from another tab
        return;
      }
      submittingRef.current = false;
      setSubmitting(false);
      setConfirming(false);
      setError(`${err?.message || "Your answers could not be sent."} They are saved; please submit again.`);
    }
  }, [quiz.id, onFinished, onEnded]);

  // The server's remaining time decides; the local clock only counts down between answers from it
  useEffect(() => {
    if (!timed) return;
    deadlineRef.current ??= now() + attempt.secondsLeft * 1000; // once: a re-render must not restart the clock
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadlineRef.current - now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) {
        clearInterval(timer);
        submit();
      }
    }, 500);
    return () => clearInterval(timer);
  }, [timed, attempt.secondsLeft, submit]);

  useEffect(() => () => clearTimeout(saveTimerRef.current), []);

  const save = async () => {
    try {
      const res = await studentApi.saveQuizAnswers(quiz.id, toList(answersRef.current));
      setSaveState("saved");
      if (timed) deadlineRef.current = now() + res.data.secondsLeft * 1000;
    } catch (err) {
      if (err?.status === 409) onEnded();
      else setSaveState("failed");
    }
  };

  const choose = (option) => {
    answersRef.current = { ...answersRef.current, [question.id]: option };
    setAnswers(answersRef.current);
    setSaveState("saving");
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(save, SAVE_DELAY_MS);
  };

  const attemptsAfter = quiz.maxAttempts === null ? null : quiz.maxAttempts - attempt.number;
  const unanswered = questions.length - answered;

  return (
    <div className="max-w-3xl mx-auto space-y-6 py-6 pb-16">
      <div className="p-6 rounded-3xl bg-white border border-gray-100 shadow-sm sticky top-0 z-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-gray-900 truncate">{quiz.title}</h2>
            <p className="text-sm text-gray-500 mt-0.5">
              {answered} of {questions.length} answered
              <span className="mx-2" aria-hidden="true">•</span>
              <span className={saveState === "failed" ? "text-red-700" : ""} aria-live="polite">
                {saveState === "saving" ? "Saving…" : saveState === "failed" ? "Not saved. Check your connection" : "Answers saved"}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            {timed && (
              <span
                role="timer"
                aria-label="Time left"
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl font-semibold tabular-nums ${
                  secondsLeft <= HURRY_SECONDS ? "bg-rose-100 text-rose-800" : "bg-gray-100 text-gray-800"
                }`}
              >
                <Clock className="w-4 h-4" />
                {formatCountdown(secondsLeft)}
              </span>
            )}
            <button
              onClick={() => setConfirming(true)}
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 transition"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Submit
            </button>
          </div>
        </div>
        <span className="sr-only" aria-live="assertive">
          {timed && secondsLeft <= HURRY_SECONDS && secondsLeft > 0 ? "Less than one minute left" : ""}
        </span>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 p-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-2xl">
          <AlertCircle className="w-5 h-5 shrink-0" /> {error}
        </div>
      )}

      <div className="p-8 rounded-3xl bg-white border border-gray-100 shadow-sm space-y-6">
        <nav aria-label="Questions" className="flex flex-wrap gap-1.5 pb-4 border-b border-gray-100">
          {questions.map((q, i) => (
            <button
              key={q.id}
              onClick={() => setIndex(i)}
              aria-current={i === index ? "step" : undefined}
              aria-label={`Question ${i + 1}, ${answers[q.id] ? "answered" : "not answered"}`}
              className={`w-9 h-9 rounded-lg text-sm font-semibold transition ${
                i === index
                  ? "bg-indigo-600 text-white"
                  : answers[q.id]
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              {i + 1}
            </button>
          ))}
        </nav>

        <fieldset>
          <legend className="text-lg font-semibold text-gray-900 leading-relaxed mb-5">{question.questionText}</legend>
          <div className="space-y-3">
            {question.options.map((option) => {
              const selected = answers[question.id] === option;
              return (
                <label
                  key={option}
                  className={`p-4 rounded-2xl border flex items-center gap-4 cursor-pointer transition focus-within:ring-2 focus-within:ring-indigo-500 ${
                    selected ? "border-indigo-600 bg-indigo-50" : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                  }`}
                >
                  <input
                    type="radio"
                    name={question.id}
                    checked={selected}
                    onChange={() => choose(option)}
                    disabled={submitting}
                    className="size-4 accent-indigo-600"
                  />
                  <span className="text-sm font-medium text-gray-800 flex-1">{option}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="flex items-center justify-between pt-4 border-t border-gray-100">
          <button
            onClick={() => setIndex(index - 1)}
            disabled={index === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-700 hover:text-gray-900 disabled:opacity-30"
          >
            <ChevronLeft className="w-4 h-4" /> Previous
          </button>
          {index < questions.length - 1 ? (
            <button
              onClick={() => setIndex(index + 1)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={() => setConfirming(true)}
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" /> Finish
            </button>
          )}
        </div>
      </div>

      {confirming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div role="dialog" aria-modal="true" aria-labelledby="submit-title" className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6">
            <h3 id="submit-title" className="text-lg font-bold text-gray-900">Submit your answers?</h3>
            <p className="text-sm text-gray-600 mt-2">
              {unanswered === 0
                ? "You answered every question."
                : `${unanswered} ${unanswered === 1 ? "question is" : "questions are"} not answered yet.`}{" "}
              {attemptsAfter === 0
                ? "This is your last attempt."
                : attemptsAfter === null
                  ? "You can try again if you don't pass."
                  : `If you don't pass, you can try again ${attemptsAfter} more ${attemptsAfter === 1 ? "time" : "times"}.`}
            </p>
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => setConfirming(false)}
                disabled={submitting}
                className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200"
              >
                Keep working
              </button>
              <button
                onClick={submit}
                disabled={submitting}
                className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />} Submit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default QuizAttempt;
