import { useState, useEffect } from "react";
import { ClipboardCheck } from "lucide-react";
import { EmptyState, Notice, Spinner } from "../../components/ui";
import studentApi from "../../utils/studentApi";
import Quiz from "./Quiz";
import QuizCard from "../components/quiz/QuizCard";

export default function CourseQuizList({ courseId, onQuizSubmitted }) {
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeQuizId, setActiveQuizId] = useState(null);

  const fetchQuizzes = async () => {
    if (!courseId) return;
    try {
      setLoading(true);
      setError("");
      const res = await studentApi.getCourseQuizzes(courseId);
      setQuizzes(res?.data || res || []);
    } catch (err) {
      console.error("Error loading course quizzes:", err);
      setError("The quizzes could not be loaded. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQuizzes();
  }, [courseId]);

  // If a quiz is active, render the Quiz component
  if (activeQuizId) {
    return (
      <Quiz
        quizId={activeQuizId}
        onBack={() => {
          setActiveQuizId(null);
          fetchQuizzes();
        }}
        onComplete={() => {
          fetchQuizzes();
          onQuizSubmitted?.();
        }}
      />
    );
  }

  if (loading) return <Spinner label="Loading the quizzes" />;
  return (
    <div className="max-w-3xl mx-auto">
      <h2 className="text-xl font-semibold mb-4">Quizzes</h2>
      {error && <Notice className="mb-4">{error}</Notice>}
      {quizzes.length === 0 && !error && <div className="card"><EmptyState icon={ClipboardCheck} title="No quizzes yet" description="The teacher has not published one for this course." /></div>}
      {quizzes.length > 0 && <ul className="card divide-y divide-line">{quizzes.map((quiz) => <QuizCard key={quiz.id} quiz={quiz} onOpen={setActiveQuizId} />)}</ul>}
    </div>
  );
}
