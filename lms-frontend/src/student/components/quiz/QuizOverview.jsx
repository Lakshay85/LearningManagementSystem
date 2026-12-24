import { useState } from "react";
import { AlertCircle, ArrowLeft, Award, CheckCircle2, ClipboardCheck, Clock, Loader2, RotateCcw, XCircle } from "lucide-react";
import { describeAttempts, describeTimeLimit } from "./quizStatus";

const Fact = ({ label, value }) => (
  <div className="px-4 py-3 rounded-2xl bg-gray-50">
    <dt className="text-xs text-gray-500">{label}</dt>
    <dd className="text-sm font-semibold text-gray-900 mt-0.5">{value}</dd>
  </div>
);

const Review = ({ answers }) => (
  <section className="space-y-4">
    <h3 className="text-base font-bold text-gray-900 px-1">Your best attempt, question by question</h3>
    {answers.map((answer, index) => (
      <div
        key={answer.questionId}
        className={`p-6 rounded-3xl bg-white border shadow-sm ${answer.isCorrect ? "border-emerald-200" : "border-rose-200"}`}
      >
        <div className="flex items-start justify-between gap-3">
          <h4 className="text-sm font-semibold text-gray-900">
            {index + 1}. {answer.questionText}
          </h4>
          <span
            className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${answer.isCorrect ? "text-emerald-700" : "text-rose-700"}`}
          >
            {answer.isCorrect ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
            {answer.isCorrect ? "Correct" : "Incorrect"}
          </span>
        </div>
        <dl className="text-sm mt-3 space-y-1">
          <div className="flex gap-2">
            <dt className="text-gray-500 w-32 shrink-0">Your answer</dt>
            <dd className="font-medium text-gray-900">{answer.selectedAnswer || "Not answered"}</dd>
          </div>
          {!answer.isCorrect && (
            <div className="flex gap-2">
              <dt className="text-gray-500 w-32 shrink-0">Correct answer</dt>
              <dd className="font-medium text-emerald-700">{answer.correctAnswer}</dd>
            </div>
          )}
        </dl>
        {answer.explanation && (
          <p className="mt-3 p-3 rounded-2xl bg-teal-50 text-sm text-teal-900">{answer.explanation}</p>
        )}
      </div>
    ))}
  </section>
);

/** Before and after an attempt: the rules, past results, and the button to start */
const QuizOverview = ({ quiz, onStart, onBack }) => {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");

  const start = async () => {
    try {
      setStarting(true);
      setError("");
      await onStart();
    } catch (err) {
      setError(err?.message || "The quiz could not be started. Please try again.");
      setStarting(false);
    }
  };

  let heading = null;
  if (quiz.passed) {
    heading = { icon: Award, style: "bg-emerald-600", text: "You passed!" };
  } else if (quiz.hasSubmitted) {
    heading = {
      icon: AlertCircle,
      style: "bg-rose-500",
      text: quiz.canStart ? "Not passed yet." : "Not passed.",
    };
  }
  const Icon = heading?.icon || ClipboardCheck;

  return (
    <div className="max-w-3xl mx-auto space-y-6 py-6">
      {onBack && (
        <button onClick={onBack} className="inline-flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-gray-900">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
      )}

      <section className="p-8 rounded-3xl bg-white border border-gray-100 shadow-sm">
        <div className="text-center">
          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4 text-white ${heading?.style || "bg-indigo-600"}`}>
            <Icon className="w-7 h-7" />
          </div>
          {heading && (
            <p className="text-lg font-bold text-gray-900">
              {heading.text} Your best score is {quiz.bestScore}%.
            </p>
          )}
          <h2 className={heading ? "text-sm text-gray-600 mt-1" : "text-xl font-bold text-gray-900"}>{quiz.title}</h2>
          {quiz.description && <p className="text-sm text-gray-500 mt-2 max-w-xl mx-auto">{quiz.description}</p>}
        </div>

        <dl className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-6">
          <Fact label="Questions" value={quiz.totalQuestions} />
          <Fact label="Time" value={describeTimeLimit(quiz.timeLimitMinutes)} />
          <Fact label="Attempts" value={describeAttempts(quiz)} />
          <Fact label="Pass at" value={`${quiz.passingScore}%`} />
        </dl>

        {quiz.canStart && (
          <div className="mt-6 text-center">
            {quiz.timeLimitMinutes && (
              <p className="flex items-center justify-center gap-2 text-sm text-gray-600 mb-4">
                <Clock className="w-4 h-4 shrink-0" />
                The clock starts when you press the button, and keeps running if you leave the page.
              </p>
            )}
            <button
              onClick={start}
              disabled={starting || quiz.totalQuestions === 0}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 transition"
            >
              {starting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : quiz.hasSubmitted ? (
                <RotateCcw className="w-4 h-4" />
              ) : null}
              {quiz.hasSubmitted ? "Try again" : "Start quiz"}
            </button>
          </div>
        )}
        {error && <p role="alert" className="mt-4 text-center text-sm text-red-700">{error}</p>}
        {quiz.hasSubmitted && quiz.canStart && (
          <p className="mt-4 text-center text-xs text-gray-500">
            The correct answers appear once you pass or have no attempts left.
          </p>
        )}
      </section>

      {quiz.submissions.length > 1 && (
        <section className="p-6 rounded-3xl bg-white border border-gray-100 shadow-sm">
          <h3 className="text-base font-bold text-gray-900 mb-3">Your attempts</h3>
          <ul className="divide-y divide-gray-100 text-sm">
            {quiz.submissions.map((submission) => (
              <li key={submission.attemptNumber} className="py-2.5 flex items-center justify-between gap-4">
                <span className="text-gray-700">Attempt {submission.attemptNumber}</span>
                <span className="text-gray-500">{new Date(submission.submittedAt).toLocaleString()}</span>
                <span className={`font-semibold ${submission.passed ? "text-emerald-700" : "text-gray-900"}`}>
                  {submission.score}%
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {quiz.review && <Review answers={quiz.review} />}
    </div>
  );
};

export default QuizOverview;
