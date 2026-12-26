import { useEffect, useState } from "react";
import { ArrowRight, Flame, Play } from "lucide-react";
import ClassLinks from "../../components/calendar/ClassLinks";
import CourseCover from "../../components/common/CourseCover";
import { Badge, Button, Card, EmptyState, Notice, Progress, Skeleton, StatStrip } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { formatDateTime, formatLearningTime } from "../../utils/formatTime";
import studentApi from "../../utils/studentApi";
import WeekChart from "../components/WeekChart";
import RecommendedVideos from "./RecommendedVideos";

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The one thing to do next, large enough to be found at once */
const NextStep = ({ data, course, onContinue, onBrowseCourses }) => {
  const next = data.continueLearning;

  if (!next) {
    let text = "Choose a course and your next lesson appears here.";
    if (data.summary.activeCourses > 0) text = "Your lessons are done. Finish the remaining quizzes and assignments to complete your courses.";
    else if (data.courses.length > 0) text = "You finished every course you joined. Ready for another?";
    return (
      <section className="card p-6 sm:p-8">
        <h2 className="text-xl font-semibold">{data.courses.length ? "Nothing left to watch" : "Start with your first course"}</h2>
        <p className="mt-1.5 text-slate-600 max-w-lg">{text}</p>
        <Button variant="primary" className="mt-5" onClick={onBrowseCourses}>Browse courses</Button>
      </section>
    );
  }
  return (
    <section className="card overflow-hidden grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="p-6 sm:p-7 flex flex-col">
        <p className="text-sm text-slate-500">{next.courseTitle}</p>
        <h2 className="mt-1 text-xl sm:text-2xl leading-snug font-bold">{next.lesson.title}</h2>
        <div className="flex items-center gap-3 mt-4 max-w-xs text-sm text-slate-500">
          <Progress value={next.progress} label={`Progress in ${next.courseTitle}`} className="flex-1" />
          <span className="tnum">{Math.round(next.progress)}% done</span>
        </div>
        <div className="mt-6"><Button variant="primary" size="lg" icon={Play} onClick={() => onContinue(next.courseId, next.lesson.contentId)}>Continue</Button></div>
      </div>
      <CourseCover course={course || { id: next.courseId, title: next.courseTitle }} className="hidden sm:block w-full h-full min-h-52" />
    </section>
  );
};

const Row = ({ title, detail, onClick, children }) => (
  <li>
    <button onClick={onClick} className="w-full flex items-center justify-between gap-4 px-5 py-3 text-left hover:bg-slate-50 transition-colors">
      <span className="min-w-0">
        <span className="block text-sm font-medium text-slate-900 truncate">{title}</span>
        {detail && <span className="block text-[0.8125rem] text-slate-500 truncate">{detail}</span>}
      </span>
      <span className="shrink-0">{children}</span>
    </button>
  </li>
);

const DueState = ({ assignment }) => {
  if (assignment.isReturned) return <Badge tone="warning">Returned for changes</Badge>;
  if (assignment.isPastDue) return <Badge tone="bad">Overdue</Badge>;
  return <span className="text-[0.8125rem] text-slate-500">{assignment.dueAt ? `Due ${formatDateTime(assignment.dueAt)}` : "No due date"}</span>;
};

const Loading = () => (
  <div role="status" aria-label="Loading your home page" className="space-y-6">
    <Skeleton className="h-56 rounded-2xl" />
    <Skeleton className="h-24 rounded-2xl" />
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6"><Skeleton className="h-72 rounded-2xl lg:col-span-2" /><Skeleton className="h-72 rounded-2xl" /></div>
  </div>
);

const MainSection = ({ enrolledCourses, onContinue, onOpenCourse, onOpenAssignment, onOpenStudy, onBrowseCourses }) => {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    studentApi
      .getDashboard()
      .then((res) => {
        setData(res);
        setError("");
      })
      .catch((err) => setError(err?.message || "Your home page could not be loaded."));
  }, [attempt]);

  const summary = data?.summary;
  const courseOf = (id) => enrolledCourses.find((item) => item.courseId === id)?.course;
  const hasPlans = data && (data.classes.length > 0 || data.assignments.length > 0 || data.flashcards.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl leading-8 font-bold">Hello, {user?.firstName || "there"}</h1>
        {data?.streakDays > 0 && (
          <p className="inline-flex items-center gap-1.5 text-sm text-slate-600"><Flame className="w-4 h-4 text-amber-500" aria-hidden="true" /> {plural(data.streakDays, "day")} of learning in a row</p>
        )}
      </div>

      {error && <Notice action={<button onClick={() => setAttempt(attempt + 1)} className="font-semibold underline">Try again</button>}>{error}</Notice>}
      {!data && !error && <Loading />}

      {data && (
        <>
          <NextStep data={data} course={courseOf(data.continueLearning?.courseId)} onContinue={onContinue} onBrowseCourses={onBrowseCourses} />

          <StatStrip
            items={[
              { label: "Learning time", value: formatLearningTime(summary.secondsThisWeek), detail: "Last 7 days" },
              { label: "Lessons completed", value: summary.lessonsCompleted, detail: "In all courses" },
              { label: "Quizzes taken", value: summary.quizzesTaken, detail: summary.averageQuizScore === null ? "No scores yet" : `${Math.round(summary.averageQuizScore)}% on average` },
              { label: "Courses finished", value: summary.completedCourses, detail: `${summary.activeCourses} in progress` },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-6 items-start">
            <div className="space-y-6">
              {hasPlans && (
                <Card title="Coming up" flush>
                  <ul className="divide-y divide-line">
                    {data.classes.map((item) => (
                      <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-slate-900 truncate">{item.title}</span>
                          <span className="block text-[0.8125rem] text-slate-500">Live class, {formatDateTime(item.startsAt)}, {item.courseTitle}</span>
                        </span>
                        <ClassLinks item={item} />
                      </li>
                    ))}
                    {data.assignments.map((item) => <Row key={item.id} title={item.title} detail={`Assignment, ${item.courseTitle}`} onClick={() => onOpenAssignment(item.courseId, item.id)}><DueState assignment={item} /></Row>)}
                    {data.flashcards.map((item) => <Row key={item.courseId} title={`${plural(item.due, "flashcard")} to repeat`} detail={item.courseTitle} onClick={() => onOpenStudy(item.courseId)}><ArrowRight className="w-4 h-4 text-slate-400" aria-hidden="true" /></Row>)}
                  </ul>
                </Card>
              )}
              <Card title="Learning time" description="Per day, last 7 days">
                {summary.secondsThisWeek > 0 ? <WeekChart days={data.activity} /> : <EmptyState title="No learning time this week yet" description="Open a lesson and it shows up here." className="py-14" />}
              </Card>
            </div>

            <Card title="My courses" flush>
              {data.courses.length === 0 && <EmptyState title="No courses yet" description="Everything you join is listed here."><Button onClick={onBrowseCourses}>Browse courses</Button></EmptyState>}
              <ul className="divide-y divide-line">
                {data.courses.slice(0, 6).map((course) => (
                  <li key={course.courseId}>
                    <button onClick={() => onOpenCourse(course.courseId)} className="w-full flex items-center gap-4 px-5 py-3.5 text-left hover:bg-slate-50 transition-colors">
                      <CourseCover course={courseOf(course.courseId) || { id: course.courseId, title: course.title }} className="w-20 h-12 rounded-md shrink-0" />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-medium text-slate-900 truncate">{course.title}</span>
                        <span className="block text-[0.8125rem] text-slate-500 truncate">{course.instructor}</span>
                        <span className="flex items-center gap-2.5 mt-1.5 text-xs text-slate-500">
                          <Progress value={course.progress} label={`Progress in ${course.title}`} className="flex-1" />
                          <span className="tnum">{course.status === "completed" ? "Finished" : `${Math.round(course.progress)}%`}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}

      <RecommendedVideos />
    </div>
  );
};

export default MainSection;
