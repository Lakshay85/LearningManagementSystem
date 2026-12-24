import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import studentApi from "../../utils/studentApi";
import QuizAttempt from "../components/quiz/QuizAttempt";
import QuizOverview from "../components/quiz/QuizOverview";

/** Shows the rules and results of a quiz, or the running attempt */
export default function Quiz({ quizId, onComplete, onBack }) {
  const [quiz, setQuiz] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      studentApi
        .getQuizForTaking(quizId)
        .then((res) => {
          setQuiz(res.data);
          setError("");
        })
        .catch((err) => setError(err?.message || "The quiz could not be loaded.")),
    [quizId]
  );

  useEffect(() => {
    load();
  }, [load]);

  const finish = useCallback(
    (result) => {
      setQuiz(result);
      onComplete?.(result);
    },
    [onComplete]
  );

  const reloadAfterEnd = useCallback(() => {
    load().then(() => onComplete?.());
  }, [load, onComplete]);

  if (error) {
    return (
      <div role="alert" className="max-w-xl mx-auto p-8 my-8 bg-white rounded-3xl border border-gray-100 shadow-sm text-center">
        <AlertCircle className="w-10 h-10 text-rose-500 mx-auto mb-3" />
        <p className="text-sm text-gray-700 mb-5">{error}</p>
        <div className="flex justify-center gap-3">
          {onBack && (
            <button onClick={onBack} className="px-5 py-2 text-sm font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl">
              Go back
            </button>
          )}
          <button onClick={load} className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl">
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!quiz) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <Loader2 className="w-8 h-8 text-indigo-600 animate-spin mb-3" />
        <p className="text-sm text-gray-500">Loading quiz...</p>
      </div>
    );
  }

  if (quiz.attempt) {
    return (
      <QuizAttempt key={quiz.attempt.id} quiz={quiz} attempt={quiz.attempt} onFinished={finish} onEnded={reloadAfterEnd} />
    );
  }

  const start = async () => {
    const res = await studentApi.startQuiz(quizId);
    setQuiz({ ...quiz, attempt: res.data });
  };

  return <QuizOverview key={quiz.attemptsUsed} quiz={quiz} onStart={start} onBack={onBack} />;
}
