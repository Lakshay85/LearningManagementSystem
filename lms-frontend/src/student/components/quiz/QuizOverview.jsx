import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import AnswerList from "../../../components/quiz/AnswerList";
import { Button, Card, Notice } from "../../../components/ui";
import { formatDateTime } from "../../../utils/formatTime";
import { describeAttempts, describeTimeLimit } from "./quizStatus";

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

  const facts = [
    ["Questions", quiz.totalQuestions],
    ["Time", describeTimeLimit(quiz.timeLimitMinutes)],
    ["Attempts", describeAttempts(quiz)],
    ["Pass at", `${quiz.passingScore}%`],
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {onBack && <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="w-4 h-4" aria-hidden="true" /> All quizzes</button>}

      <section className="card p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="flex-1 min-w-64">
            <h2 className="text-2xl font-bold">{quiz.title}</h2>
            {quiz.description && <p className="mt-1.5 text-slate-600 text-pretty">{quiz.description}</p>}
          </div>
          {quiz.hasSubmitted && (
            <div className="text-right">
              <p className={`text-4xl leading-none font-bold tnum ${quiz.passed ? "text-emerald-700" : "text-slate-900"}`}>{Math.round(quiz.bestScore)}%</p>
              <p className="mt-2 text-sm text-slate-600">{quiz.passed ? "Passed" : quiz.canStart ? "Not passed yet" : "Not passed"}</p>
            </div>
          )}
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-5 border-t border-line">
          {facts.map(([label, value]) => <div key={label}><dt className="text-[0.8125rem] text-slate-500">{label}</dt><dd className="mt-0.5 text-sm font-semibold text-slate-900">{value}</dd></div>)}
        </dl>

        {quiz.canStart && (
          <div className="flex flex-wrap items-center gap-4 mt-6">
            <Button variant="primary" size="lg" loading={starting} disabled={quiz.totalQuestions === 0} onClick={start}>{quiz.hasSubmitted ? "Try again" : "Start the quiz"}</Button>
            <p className="flex-1 min-w-60 text-[0.8125rem] text-slate-500 text-pretty">
              {quiz.timeLimitMinutes && "The clock starts with this button, and keeps running if you leave the page. "}
              {quiz.hasSubmitted && "The correct answers appear once you pass or have no attempts left."}
            </p>
          </div>
        )}
        {error && <Notice className="mt-4">{error}</Notice>}
      </section>

      {quiz.submissions.length > 1 && (
        <Card title="Your attempts" flush>
          <ul className="divide-y divide-line text-sm">
            {quiz.submissions.map((submission) => (
              <li key={submission.attemptNumber} className="flex items-center justify-between gap-4 px-5 py-3">
                <span className="font-medium">Attempt {submission.attemptNumber}</span>
                <span className="text-slate-500">{formatDateTime(submission.submittedAt)}</span>
                <span className={`font-semibold tnum ${submission.passed ? "text-emerald-700" : "text-slate-900"}`}>{Math.round(submission.score)}%</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {quiz.review && <Card title="Your best attempt" description="Question by question" flush><AnswerList answers={quiz.review} /></Card>}
    </div>
  );
};

export default QuizOverview;
