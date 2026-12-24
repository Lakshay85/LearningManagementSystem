import { useState, useEffect } from "react";
import { HelpCircle, BookOpen, AlertCircle, Loader2 } from "lucide-react";
import studentApi from "../../utils/studentApi";
import Quiz from "./Quiz";
import QuizCard from "../components/quiz/QuizCard";

export default function StudentQuizHub({ onQuizSubmitted }) {
  const [enrolledCourses, setEnrolledCourses] = useState([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [quizzes, setQuizzes] = useState([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [loadingQuizzes, setLoadingQuizzes] = useState(false);
  const [error, setError] = useState("");
  const [activeQuizId, setActiveQuizId] = useState(null);

  // 1. Fetch student's enrolled courses
  useEffect(() => {
    const fetchEnrolled = async () => {
      try {
        setLoadingCourses(true);
        const res = await studentApi.getMyEnrolledCourses();
        const enrollments = res?.data || res || [];
        const courses = enrollments
          .map((e) => e.course || e)
          .filter((c) => c && c.id);

        setEnrolledCourses(courses);
        if (courses.length > 0) {
          setSelectedCourseId(courses[0].id);
        }
      } catch (err) {
        console.error("Failed to load enrolled courses:", err);
        setError("Failed to load your enrolled courses.");
      } finally {
        setLoadingCourses(false);
      }
    };
    fetchEnrolled();
  }, []);

  // 2. Fetch quizzes for selected course
  const fetchQuizzes = async (courseId) => {
    if (!courseId) return;
    try {
      setLoadingQuizzes(true);
      setError("");
      const res = await studentApi.getCourseQuizzes(courseId);
      setQuizzes(res?.data || res || []);
    } catch (err) {
      console.error("Failed to load quizzes:", err);
      setError("Failed to load quizzes for this course.");
    } finally {
      setLoadingQuizzes(false);
    }
  };

  useEffect(() => {
    if (selectedCourseId) {
      fetchQuizzes(selectedCourseId);
    }
  }, [selectedCourseId]);

  // If a quiz is being taken or viewed, render Quiz component
  if (activeQuizId) {
    return (
      <Quiz
        quizId={activeQuizId}
        onBack={() => {
          setActiveQuizId(null);
          fetchQuizzes(selectedCourseId);
        }}
        onComplete={() => {
          fetchQuizzes(selectedCourseId);
          onQuizSubmitted?.();
        }}
      />
    );
  }

  if (loadingCourses) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[350px]">
        <Loader2 className="w-8 h-8 text-indigo-600 animate-spin mb-3" />
        <p className="text-xs text-gray-500 font-medium">Loading your enrolled courses...</p>
      </div>
    );
  }

  const selectedCourse = enrolledCourses.find((c) => c.id === selectedCourseId);

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fadeIn pb-16">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-black tracking-tight text-gray-900">
          Quizzes & Knowledge Checks
        </h1>
        <p className="text-xs text-gray-500 mt-1">
          Take assessments created by your faculty to test your mastery.
        </p>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-2xl">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {enrolledCourses.length === 0 ? (
        <div className="p-16 text-center bg-white rounded-3xl border border-gray-100 shadow-sm">
          <BookOpen className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-gray-800">No Enrolled Courses Found</h3>
          <p className="text-xs text-gray-400 mt-1 max-w-sm mx-auto">
            Enroll in courses to access course-specific quizzes and AI assessments.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Course Tabs / Selection */}
          <div className="p-5 rounded-3xl bg-white border border-gray-100 shadow-sm flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 overflow-x-auto max-w-full pb-1">
              {enrolledCourses.map((c) => {
                const isSelected = c.id === selectedCourseId;
                return (
                  <button
                    key={c.id}
                    onClick={() => setSelectedCourseId(c.id)}
                    className={`px-4 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap transition-all ${
                      isSelected
                        ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
                        : "bg-gray-50 text-gray-600 hover:bg-gray-100"
                    }`}
                  >
                    {c.title}
                  </button>
                );
              })}
            </div>

            <span className="text-xs font-medium text-gray-400">
              {quizzes.length} {quizzes.length === 1 ? "quiz" : "quizzes"} in this course
            </span>
          </div>

          {/* Quizzes List */}
          {loadingQuizzes ? (
            <div className="flex flex-col items-center justify-center min-h-[250px]">
              <Loader2 className="w-7 h-7 text-indigo-600 animate-spin mb-2" />
              <p className="text-xs text-gray-400">Loading quizzes...</p>
            </div>
          ) : quizzes.length === 0 ? (
            <div className="p-16 text-center bg-white rounded-3xl border border-gray-100 shadow-sm">
              <HelpCircle className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-gray-700">No Quizzes Published Yet</h3>
              <p className="text-xs text-gray-400 mt-1 max-w-sm mx-auto">
                Your instructor has not yet published any quizzes for{" "}
                <strong className="text-gray-600">{selectedCourse?.title}</strong>. Check back soon!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {quizzes.map((quiz) => (
              <QuizCard key={quiz.id} quiz={quiz} onOpen={setActiveQuizId} />
            ))}
          </div>
          )}
        </div>
      )}
    </div>
  );
}
