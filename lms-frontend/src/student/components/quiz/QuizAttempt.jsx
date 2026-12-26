import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Clock } from "lucide-react";
import ConfirmationModal from "../../../components/common/ConfirmationModal";
import { Button, Notice } from "../../../components/ui";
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
    <div className="max-w-3xl mx-auto">
      <div className="card shadow-sm sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="min-w-0">
          <h2 className="font-semibold truncate">{quiz.title}</h2>
          <p className="text-[0.8125rem] text-slate-500">
            {answered} of {questions.length} answered,{" "}
            <span className={saveState === "failed" ? "text-red-700 font-medium" : ""} aria-live="polite">
              {saveState === "saving" ? "saving" : saveState === "failed" ? "not saved, check your connection" : "saved"}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-3">
          {timed && (
            <span role="timer" aria-label="Time left" className={`inline-flex items-center gap-2 h-9 px-3 rounded-lg font-semibold tnum ${secondsLeft <= HURRY_SECONDS ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-800"}`}>
              <Clock className="w-4 h-4" aria-hidden="true" /> {formatCountdown(secondsLeft)}
            </span>
          )}
          <Button variant="primary" loading={submitting} onClick={() => setConfirming(true)}>Hand in</Button>
        </div>
        <span className="sr-only" aria-live="assertive">{timed && secondsLeft <= HURRY_SECONDS && secondsLeft > 0 ? "Less than one minute left" : ""}</span>
      </div>

      {error && <Notice className="mt-4">{error}</Notice>}

      <div className="card mt-4 p-5 sm:p-8">
        <nav aria-label="Questions" className="flex flex-wrap gap-1.5">
          {questions.map((q, i) => (
            <button
              key={q.id}
              onClick={() => setIndex(i)}
              aria-current={i === index ? "step" : undefined}
              aria-label={`Question ${i + 1}, ${answers[q.id] ? "answered" : "not answered"}`}
              className={`w-9 h-9 rounded-lg border text-sm font-semibold tnum transition-colors ${
                i === index ? "border-brand-600 bg-brand-600 text-white" : answers[q.id] ? "border-brand-200 bg-brand-50 text-brand-700" : "border-line text-slate-600 hover:border-slate-300"
              }`}
            >
              {i + 1}
            </button>
          ))}
        </nav>

        <fieldset className="mt-7">
          <legend className="text-xl leading-snug font-semibold text-pretty">{question.questionText}</legend>
          <div className="mt-5 space-y-2.5">
            {question.options.map((option) => {
              const selected = answers[question.id] === option;
              return (
                <label key={option} className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl border cursor-pointer transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-500 ${selected ? "border-brand-500 bg-brand-50" : "border-line hover:border-slate-300 hover:bg-slate-50"}`}>
                  <input type="radio" name={question.id} checked={selected} onChange={() => choose(option)} disabled={submitting} className="size-4 outline-none" />
                  <span className={`flex-1 text-[0.9375rem] ${selected ? "font-medium text-slate-900" : "text-slate-800"}`}>{option}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="flex items-center justify-between mt-8">
          <Button variant="ghost" icon={ChevronLeft} disabled={index === 0} onClick={() => setIndex(index - 1)}>Previous</Button>
          {index < questions.length - 1 ? (
            <button onClick={() => setIndex(index + 1)} className="btn btn-secondary">Next <ChevronRight aria-hidden="true" /></button>
          ) : (
            <Button variant="primary" disabled={submitting} onClick={() => setConfirming(true)}>Finish</Button>
          )}
        </div>
      </div>

      <ConfirmationModal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={submit}
        title="Hand in your answers?"
        message={`${unanswered === 0 ? "You answered every question." : `${unanswered} ${unanswered === 1 ? "question is" : "questions are"} not answered yet.`} ${
          attemptsAfter === 0
            ? "This is your last attempt."
            : attemptsAfter === null
              ? "You can try again if you don't pass."
              : `If you don't pass, you can try again ${attemptsAfter} more ${attemptsAfter === 1 ? "time" : "times"}.`
        }`}
        confirmText="Hand in"
        cancelText="Keep working"
      />
    </div>
  );
};

export default QuizAttempt;
