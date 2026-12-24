import { useState, useEffect } from "react";
import { HelpCircle, AlertCircle, Loader2 } from "lucide-react";
import studentApi from "../../utils/studentApi";
import Quiz from "./Quiz";
import QuizCard from "../components/quiz/QuizCard";

export default function CourseQuizList({ courseId, courseTitle, onQuizSubmitted }) {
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
      setError("Failed to load quizzes for this course.");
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

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-12">
        <Loader2 className="w-8 h-8 text-emerald-600 animate-spin mb-3" />
        <p className="text-xs font-medium text-gray-500">Loading course quizzes...</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fadeIn p-4">
      <div className="flex items-center justify-between pb-3 border-b border-gray-100">
        <div>
          <h3 className="text-base font-bold text-gray-900">Course Quizzes & Assessments</h3>
          <p className="text-xs text-gray-500">
            Complete quizzes to test your understanding of {courseTitle || "the course"}
          </p>
        </div>
        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700">
          {quizzes.length} {quizzes.length === 1 ? "quiz" : "quizzes"}
        </span>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {quizzes.length === 0 ? (
        <div className="p-12 text-center bg-gray-50/60 rounded-3xl border border-gray-100">
          <HelpCircle className="w-10 h-10 text-gray-300 mx-auto mb-2" />
          <h4 className="text-sm font-bold text-gray-700">No quizzes available</h4>
          <p className="text-xs text-gray-400 mt-1 max-w-sm mx-auto">
            The instructor has not published any quizzes for this course yet.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {quizzes.map((quiz) => (
              <QuizCard key={quiz.id} quiz={quiz} onOpen={setActiveQuizId} />
            ))}
          </div>
      )}
    </div>
  );
}
