import { useEffect, useState } from "react";
import { ArrowRight, CalendarDays, CircleCheckBig, MessageCircleQuestion, NotebookPen, Plus, Upload, Video } from "lucide-react";
import CourseCover from "../../components/common/CourseCover";
import { Badge, Button, Card, EmptyState, Notice, PageHeader, Skeleton, StatStrip } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import assignmentApi from "../../utils/assignmentApi";
import discussionApi from "../../utils/discussionApi";
import facultyApi from "../../utils/facultyApi";
import { formatDateTime, formatLearningTime } from "../../utils/formatTime";
import liveApi from "../../utils/liveApi";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Compares the last 30 days with the 30 before them */
const change = (now, before, format = String) => {
  if (now === before) return { detail: "Last 30 days, no change" };
  return { detail: `Last 30 days, ${now > before ? "up" : "down"} from ${format(before)}`, trend: now > before ? "up" : "down" };
};

const loadPage = async () => {
  const [courses, stats, engagement] = await Promise.all([facultyApi.getMyCourses(), facultyApi.getMyVideoStats(), facultyApi.getEngagement()]);
  // Extras: the page is useful without them
  const start = new Date();
  const [questions, events, ...assignments] = await Promise.allSettled([
    discussionApi.inbox({ unanswered: true }),
    liveApi.events(start, new Date(start.getTime() + WEEK_MS)),
    ...courses.map((course) => assignmentApi.listForCourse(course.id)),
  ]);
  return {
    courses,
    stats: stats.data,
    engagement,
    unanswered: questions.value?.unanswered || 0,
    classes: (events.value || []).filter((event) => event.kind === "class" && !event.isCancelled).slice(0, 4),
    toGrade: assignments.flatMap((list) => list.value || []).filter((assignment) => assignment.toGrade > 0),
  };
};

const Task = ({ icon: Icon, title, detail, onClick }) => (
  <li>
    <button onClick={onClick} className="w-full flex items-center gap-4 px-5 py-3.5 text-left hover:bg-slate-50 transition-colors">
      <span className="grid place-items-center w-9 h-9 rounded-lg bg-brand-50 text-brand-700 shrink-0">{Icon && <Icon className="w-4.5 h-4.5" aria-hidden="true" />}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium text-slate-900">{title}</span>
        <span className="block text-[0.8125rem] text-slate-500 truncate">{detail}</span>
      </span>
      <ArrowRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
    </button>
  </li>
);

const DashboardOverview = ({ setActiveTab }) => {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    loadPage()
      .then((result) => {
        setData(result);
        setError("");
      })
      .catch((err) => setError(err?.message || "Your home page could not be loaded."));
  }, [attempt]);

  const nothingToDo = data && data.unanswered === 0 && data.toGrade.length === 0;
  const waiting = data?.toGrade.reduce((sum, assignment) => sum + assignment.toGrade, 0);

  return (
    <div className="space-y-6">
      <PageHeader title={`Hello, ${user?.firstName || "there"}`} description="What your students are doing, and what waits for you.">
        <Button icon={Upload} onClick={() => setActiveTab("upload")}>Upload a video</Button>
        <Button variant="primary" icon={Plus} onClick={() => setActiveTab("course-create")}>New course</Button>
      </PageHeader>

      {error && <Notice action={<button onClick={() => setAttempt(attempt + 1)} className="font-semibold underline">Try again</button>}>{error}</Notice>}
      {!data && !error && <div role="status" aria-label="Loading" className="space-y-6"><Skeleton className="h-28 rounded-2xl" /><Skeleton className="h-72 rounded-2xl" /></div>}

      {data && (
        <>
          <StatStrip
            items={[
              { label: "Active students", value: data.engagement.activeStudents, ...change(data.engagement.activeStudents, data.engagement.activeStudentsBefore) },
              { label: "Learning time", value: formatLearningTime(data.engagement.learningSeconds), ...change(data.engagement.learningSeconds, data.engagement.learningSecondsBefore, formatLearningTime) },
              { label: "Video views", value: (data.stats?.totalViews || 0).toLocaleString(), detail: plural(data.stats?.totalVideos || 0, "video") },
              { label: "Courses", value: data.courses.length, detail: `${data.courses.filter((course) => course.status === "published").length} published` },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <Card title="Waiting for you" flush>
              {nothingToDo ? (
                <EmptyState icon={CircleCheckBig} title="Nothing is waiting" description="New questions and handed-in work show up here." className="py-10" />
              ) : (
                <ul className="divide-y divide-line">
                  {data.unanswered > 0 && <Task icon={MessageCircleQuestion} title={`${plural(data.unanswered, "question")} to answer`} detail="Asked by students under your lessons" onClick={() => setActiveTab("questions")} />}
                  {waiting > 0 && <Task icon={NotebookPen} title={`${plural(waiting, "submission")} to grade`} detail={data.toGrade.map((assignment) => assignment.title).join(", ")} onClick={() => setActiveTab("assignments")} />}
                </ul>
              )}
            </Card>
            <Card title="Live classes this week" flush action={<button onClick={() => setActiveTab("calendar")} className="link text-sm">Calendar</button>}>
              {data.classes.length === 0 ? (
                <EmptyState icon={CalendarDays} title="No class is planned" className="py-10"><Button size="sm" onClick={() => setActiveTab("calendar")}>Plan a class</Button></EmptyState>
              ) : (
                <ul className="divide-y divide-line">
                  {data.classes.map((item) => (
                    <li key={item.id} className="flex items-center gap-4 px-5 py-3.5">
                      <span className="grid place-items-center w-9 h-9 rounded-lg bg-brand-50 text-brand-700 shrink-0"><Video className="w-4.5 h-4.5" aria-hidden="true" /></span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-medium text-slate-900 truncate">{item.title}</span>
                        <span className="block text-[0.8125rem] text-slate-500 truncate">{formatDateTime(item.startsAt)}, {item.courseTitle}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card title="Your courses" flush action={<button onClick={() => setActiveTab("courses")} className="link text-sm">All courses</button>}>
            {data.courses.length === 0 && <EmptyState title="No courses yet" description="A course holds your lessons, quizzes and live classes."><Button variant="primary" onClick={() => setActiveTab("course-create")}>Create a course</Button></EmptyState>}
            <ul className="divide-y divide-line">
              {data.courses.slice(0, 5).map((course) => (
                <li key={course.id} className="flex items-center gap-4 px-5 py-3">
                  <CourseCover course={course} className="w-20 h-12 rounded-md shrink-0" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-slate-900 truncate">{course.title}</span>
                    <span className="block text-[0.8125rem] text-slate-500">{plural(course.enrollmentCount || 0, "student")}</span>
                  </span>
                  <Badge tone={course.status === "published" ? "good" : "neutral"}>{course.status === "published" ? "Published" : course.status === "archived" ? "Archived" : course.status === "pending_review" ? "In review" : "Draft"}</Badge>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
};

export default DashboardOverview;
