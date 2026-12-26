import { useEffect, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import RecommendedVideos from "./RecommendedVideos";
import WeekChart from "../components/WeekChart";
import ClassLinks from "../../components/calendar/ClassLinks";
import LmsLogo from "../../components/common/LmsLogo";
import notificationApi from "../../utils/notificationApi";
import studentApi from "../../utils/studentApi";
import { formatDateTime, formatLearningTime } from "../../utils/formatTime";

const Card = ({ title, subtitle, className = "", children }) => (
  <section className={`bg-white rounded-[2.5rem] p-8 shadow-sm border border-slate-100 ${className}`}>
    <h2 className="text-xl font-bold text-slate-900">{title}</h2>
    {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
    <div className="mt-6">{children}</div>
  </section>
);

const Stat = ({ icon, tint, label, value, detail }) => (
  <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-100">
    <div className={`size-10 rounded-2xl flex items-center justify-center mb-4 ${tint}`}>
      <span className="material-symbols-outlined text-xl" aria-hidden="true">{icon}</span>
    </div>
    <p className="text-2xl font-bold text-slate-900">{value}</p>
    <p className="text-sm font-medium text-slate-700">{label}</p>
    <p className="text-xs text-slate-500 mt-1">{detail}</p>
  </div>
);

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

const WelcomeCard = ({ name, data, onContinue, onBrowseCourses }) => {
  const next = data.continueLearning;
  const { activeCourses } = data.summary;

  let message = "Enroll in a course to start learning.";
  if (next) message = `Up next in ${next.courseTitle}: ${next.lesson.title}`;
  else if (activeCourses > 0) message = "Your lessons are done. Finish the remaining quizzes and assignments to complete your courses.";
  else if (data.courses.length > 0) message = "You've finished every course you enrolled in. Ready for another?";

  return (
    <div className="w-full bg-indigo-600 rounded-[2.5rem] p-10 shadow-xl shadow-indigo-500/10 mb-8 relative overflow-hidden text-white">
      <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-8">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-bold mb-3">Welcome back, {name}! 👋</h2>
          <p className="text-indigo-100 text-lg leading-relaxed">{message}</p>
          {next && (
            <div className="flex items-center gap-3 mt-5 max-w-sm">
              <div className="flex-1 h-2 rounded-full bg-white/20 overflow-hidden">
                <div className="h-full rounded-full bg-white" style={{ width: `${next.progress}%` }} />
              </div>
              <span className="text-sm text-indigo-100">{Math.round(next.progress)}% done</span>
            </div>
          )}
          <button
            onClick={next ? () => onContinue(next.courseId, next.lesson.contentId) : onBrowseCourses}
            className="mt-7 px-6 py-3 bg-white text-indigo-600 font-bold rounded-2xl hover:bg-indigo-50 transition-colors shadow-lg"
          >
            {next ? "Continue learning" : "Browse courses"}
          </button>
        </div>
        <div className="shrink-0">
          <p className="text-4xl font-bold">{plural(data.streakDays, "day")}</p>
          <p className="text-indigo-100">
            {data.streakDays > 0 ? "learning streak" : "streak. Learn today to start one"}
          </p>
        </div>
      </div>
      <div className="absolute -right-20 -top-20 size-64 bg-indigo-500/30 rounded-full blur-3xl" />
    </div>
  );
};

const CourseProgressList = ({ courses, onOpenCourse, onBrowseCourses }) => {
  if (courses.length === 0) {
    return (
      <div className="text-center py-6">
        <p className="text-sm text-slate-500 mb-3">You haven't enrolled in a course yet.</p>
        <button onClick={onBrowseCourses} className="text-sm font-semibold text-indigo-600 hover:text-indigo-800">
          Browse courses
        </button>
      </div>
    );
  }
  return (
    <ul className="space-y-1 -mx-3">
      {courses.slice(0, 5).map((course) => (
        <li key={course.courseId}>
          <button
            onClick={() => onOpenCourse(course.courseId)}
            className="w-full text-left p-3 rounded-2xl hover:bg-slate-50 transition-colors"
          >
            <span className="flex items-baseline justify-between gap-3">
              <span className="font-semibold text-sm text-slate-900 truncate">{course.title}</span>
              <span className="text-xs text-slate-500 shrink-0">
                {course.status === "completed" ? "Completed" : `${Math.round(course.progress)}%`}
              </span>
            </span>
            <span className="block text-xs text-slate-500 mb-2">{course.instructor}</span>
            <span className="block h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <span
                className={`block h-full rounded-full ${course.status === "completed" ? "bg-emerald-600" : "bg-indigo-600"}`}
                style={{ width: `${course.progress}%` }}
              />
            </span>
          </button>
          {course.certificateCode && (
            <a
              href={`/certificate/${course.certificateCode}`}
              target="_blank"
              rel="noreferrer"
              className="inline-block ml-3 mb-2 text-xs font-semibold text-emerald-700 hover:underline"
            >
              View certificate
            </a>
          )}
        </li>
      ))}
    </ul>
  );
};

const AssignmentsDue = ({ assignments, onOpen }) => (
  <Card title="To hand in" className="mb-8">
    <ul className="-mx-3 -my-2">
      {assignments.map((assignment) => (
        <li key={assignment.id}>
          <button
            onClick={() => onOpen(assignment.courseId, assignment.id)}
            className="w-full text-left p-3 rounded-2xl hover:bg-slate-50 transition-colors flex items-center justify-between gap-4"
          >
            <span className="min-w-0">
              <span className="block font-semibold text-sm text-slate-900 truncate">{assignment.title}</span>
              <span className="block text-xs text-slate-500">{assignment.courseTitle}</span>
            </span>
            <span className={`text-xs font-semibold shrink-0 ${assignment.isPastDue || assignment.isReturned ? "text-rose-700" : "text-slate-600"}`}>
              {assignment.isReturned
                ? "Returned for changes"
                : assignment.isPastDue
                  ? "Overdue"
                  : assignment.dueAt
                    ? `Due ${formatDateTime(assignment.dueAt)}`
                    : "No due date"}
            </span>
          </button>
        </li>
      ))}
    </ul>
  </Card>
);

const NextClasses = ({ classes }) => (
  <Card title="Live classes" className="mb-8">
    <ul className="divide-y divide-slate-100 -my-3">
      {classes.map((item) => (
        <li key={item.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
          <span className="min-w-0">
            <span className="block font-semibold text-sm text-slate-900 truncate">{item.title}</span>
            <span className="block text-xs text-slate-500">{formatDateTime(item.startsAt)}, {item.courseTitle}</span>
          </span>
          <ClassLinks item={item} />
        </li>
      ))}
    </ul>
  </Card>
);

const CardsDue = ({ courses, onOpen }) => (
  <Card title="Flashcards to repeat" className="mb-8">
    <ul className="-mx-3 -my-2">
      {courses.map((course) => (
        <li key={course.courseId}>
          <button
            onClick={() => onOpen(course.courseId)}
            className="w-full text-left p-3 rounded-2xl hover:bg-slate-50 transition-colors flex items-center justify-between gap-4"
          >
            <span className="font-semibold text-sm text-slate-900 truncate">{course.courseTitle}</span>
            <span className="text-xs font-semibold text-slate-600 shrink-0">{plural(course.due, "card")}</span>
          </button>
        </li>
      ))}
    </ul>
  </Card>
);

const MainSection = ({ onToggleNotifications, onContinue, onOpenCourse, onOpenAssignment, onOpenStudy, onBrowseCourses }) => {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [unread, setUnread] = useState(0);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    studentApi
      .getDashboard()
      .then((res) => {
        setData(res);
        setError("");
      })
      .catch((err) => setError(err?.message || "Your dashboard could not be loaded."));
  }, [attempt]);

  useEffect(() => {
    notificationApi
      .getUnreadCount()
      .then((res) => setUnread(res?.unreadCount || 0))
      .catch(() => {}); // the bell still opens the list without its dot
  }, []);

  const summary = data?.summary;
  const learnedThisWeek = summary?.secondsThisWeek > 0;

  return (
    <div className="max-w-7xl mx-auto font-sans">
      {/* Header */}
      <div className="flex items-center justify-between gap-6 mb-10">
        <div className="flex items-center gap-3.5">
          <LmsLogo size={42} />
          <h1 className="text-3xl font-bold text-slate-900 tracking-tight">Overview</h1>
        </div>
        <button
          onClick={onToggleNotifications}
          aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
          className="p-2.5 rounded-xl bg-white text-slate-500 shadow-sm hover:shadow-md transition-all relative group"
        >
          <span className="material-symbols-outlined group-hover:text-indigo-600 transition-colors">notifications</span>
          {unread > 0 && (
            <span className="absolute top-2.5 right-2.5 size-2 bg-red-500 rounded-full border-2 border-white box-content" />
          )}
        </button>
      </div>

      {error && (
        <div role="alert" className="mb-8 p-6 rounded-3xl bg-white border border-red-200 flex items-center justify-between gap-4">
          <p className="text-sm text-slate-700">{error}</p>
          <button onClick={() => setAttempt(attempt + 1)} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700">
            Try again
          </button>
        </div>
      )}

      {!data && !error && (
        <div aria-label="Loading your dashboard" className="animate-pulse mb-8 space-y-8">
          <div className="h-56 rounded-[2.5rem] bg-slate-200" />
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-6">
            {[0, 1, 2, 3].map((n) => <div key={n} className="h-40 rounded-3xl bg-slate-200" />)}
          </div>
        </div>
      )}

      {data && (
        <>
          <WelcomeCard
            name={user?.firstName || "there"}
            data={data}
            onContinue={onContinue}
            onBrowseCourses={onBrowseCourses}
          />

          {data.classes.length > 0 && <NextClasses classes={data.classes} />}
          {data.assignments.length > 0 && <AssignmentsDue assignments={data.assignments} onOpen={onOpenAssignment} />}
          {data.flashcards.length > 0 && <CardsDue courses={data.flashcards} onOpen={onOpenStudy} />}

          <div className="grid grid-cols-2 xl:grid-cols-4 gap-6 mb-8">
            <Stat
              icon="schedule" tint="bg-indigo-50 text-indigo-600"
              label="Learning time" value={formatLearningTime(summary.secondsThisWeek)} detail="Last 7 days"
            />
            <Stat
              icon="task_alt" tint="bg-emerald-50 text-emerald-700"
              label="Lessons completed" value={summary.lessonsCompleted} detail="Across all courses"
            />
            <Stat
              icon="quiz" tint="bg-amber-50 text-amber-700"
              label="Quizzes taken" value={summary.quizzesTaken}
              detail={summary.averageQuizScore === null ? "No scores yet" : `${summary.averageQuizScore}% average score`}
            />
            <Stat
              icon="school" tint="bg-purple-50 text-purple-700"
              label="Courses finished" value={summary.completedCourses}
              detail={`${summary.activeCourses} in progress`}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-8">
            <Card title="Learning time" subtitle="Per day, last 7 days" className="lg:col-span-2">
              {learnedThisWeek ? (
                <WeekChart days={data.activity} />
              ) : (
                <p className="h-52 flex items-center justify-center text-sm text-slate-500 text-center">
                  No learning time this week yet. Open a lesson and it will show up here.
                </p>
              )}
            </Card>
            <Card title="My courses">
              <CourseProgressList
                courses={data.courses}
                onOpenCourse={onOpenCourse}
                onBrowseCourses={onBrowseCourses}
              />
            </Card>
          </div>
        </>
      )}

      <RecommendedVideos />
    </div>
  );
};

export default MainSection;
