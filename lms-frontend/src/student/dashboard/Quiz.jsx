import { useCallback, useEffect, useState } from "react";
import { Button, Notice, Spinner } from "../../components/ui";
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
      <div className="max-w-xl mx-auto py-10">
        <Notice>{error}</Notice>
        <div className="flex gap-2 mt-4">
          {onBack && <Button onClick={onBack}>Go back</Button>}
          <Button variant="primary" onClick={load}>Try again</Button>
        </div>
      </div>
    );
  }

  if (!quiz) return <Spinner label="Loading the quiz" />;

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
