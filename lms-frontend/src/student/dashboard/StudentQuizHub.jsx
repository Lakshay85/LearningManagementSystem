import { useState, useEffect } from "react";
import { ClipboardCheck } from "lucide-react";
import { EmptyState, Notice, PageHeader, Spinner, Tabs } from "../../components/ui";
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

  const selectedCourse = enrolledCourses.find((c) => c.id === selectedCourseId);

  return (
    <>
      <PageHeader title="Quizzes" description="Check what you know, course by course." />
      {error && <Notice className="mb-5">{error}</Notice>}
      {loadingCourses && <Spinner label="Loading your courses" />}
      {!loadingCourses && enrolledCourses.length === 0 && (
        <div className="card"><EmptyState icon={ClipboardCheck} title="No quizzes yet" description="Join a course, and its quizzes appear here." /></div>
      )}
      {enrolledCourses.length > 0 && (
        <>
          <Tabs label="Your courses" tabs={enrolledCourses.map((c) => ({ id: c.id, label: c.title }))} value={selectedCourseId} onChange={setSelectedCourseId} className="mb-5" />
          {loadingQuizzes ? (
            <Spinner label="Loading the quizzes" />
          ) : quizzes.length === 0 ? (
            <div className="card"><EmptyState icon={ClipboardCheck} title="No quizzes yet" description={`The teacher has not published a quiz for ${selectedCourse?.title}.`} /></div>
          ) : (
            <ul className="card divide-y divide-line">{quizzes.map((quiz) => <QuizCard key={quiz.id} quiz={quiz} onOpen={setActiveQuizId} />)}</ul>
          )}
        </>
      )}
    </>
  );
}
