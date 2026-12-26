import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import WeekChart from "../student/components/WeekChart";
import ConfirmationModal from "../components/common/ConfirmationModal";
import { Avatar, Badge, Button, Card, EmptyState, Notice, PageHeader, Progress, Spinner, StatStrip } from "../components/ui";
import familyApi from "../utils/familyApi";
import { formatDateTime, formatLearningTime } from "../utils/formatTime";

const Result = ({ item }) => (
  <li className="px-5 py-3.5">
    <div className="flex items-start justify-between gap-4 text-sm">
      <span className="min-w-0">
        <span className="block font-medium text-slate-900">{item.title}</span>
        <span className="block text-[0.8125rem] text-slate-500">{item.kind === "quiz" ? "Quiz" : "Assignment"}, {item.courseTitle}, {formatDateTime(item.at)}</span>
      </span>
      <span className={`font-semibold shrink-0 tnum ${item.passed === false ? "text-red-700" : "text-slate-900"}`}>
        {item.kind === "quiz" ? `${Math.round(item.percent)}%${item.passed ? "" : ", not passed"}` : `${item.points} of ${item.maxPoints}`}
      </span>
    </div>
    {item.feedback && <p className="mt-2 px-3 py-2 rounded-lg bg-sunken border border-line text-sm text-slate-700 whitespace-pre-wrap">{item.feedback}</p>}
  </li>
);

/** What a parent sees of one child */
const ChildProgress = ({ childId, onBack, onUnlinked }) => {
  const [child, setChild] = useState(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    familyApi.child(childId).then(setChild).catch((err) => setError(err?.message || "The progress could not be loaded."));
  }, [childId]);

  const unlink = async () => {
    setAsking(false);
    try {
      await familyApi.unlink(childId);
      onUnlinked();
    } catch (err) {
      setError(err?.message || "The link could not be removed.");
    }
  };

  const back = <button onClick={onBack} className="inline-flex items-center gap-1.5 mb-3 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="w-4 h-4" aria-hidden="true" /> All children</button>;
  if (!child) return <>{back}{error ? <Notice>{error}</Notice> : <Spinner label="Loading the progress" />}</>;

  return (
    <div className="space-y-6">
      <PageHeader back={back} title={<span className="flex items-center gap-3.5"><Avatar user={child} size={44} /> {child.name}</span>}>
        <Button variant="danger-quiet" onClick={() => setAsking(true)}>End the link</Button>
      </PageHeader>
      {error && <Notice>{error}</Notice>}
      <StatStrip
        items={[
          { label: "Learning time", value: formatLearningTime(child.summary.secondsThisWeek), detail: "Last 7 days" },
          { label: "Learning streak", value: `${child.streakDays} ${child.streakDays === 1 ? "day" : "days"}`, detail: "In a row" },
          { label: "Average quiz score", value: child.summary.averageQuizScore === null ? "None yet" : `${Math.round(child.summary.averageQuizScore)}%` },
          { label: "Live classes joined", value: child.attendance.held ? `${child.attendance.joined} of ${child.attendance.held}` : "None yet" },
        ]}
      />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <Card title="Courses" flush>
          {child.courses.length === 0 && <EmptyState title="No courses yet" />}
          <ul className="divide-y divide-line">
            {child.courses.map((course) => (
              <li key={course.courseId} className="px-5 py-3.5 text-sm">
                <div className="flex items-center justify-between gap-4"><span className="font-medium text-slate-900 truncate">{course.title}</span><span className="text-slate-600 shrink-0 tnum">{course.status === "completed" ? "Finished" : `${Math.round(course.progress)}%`}</span></div>
                <Progress value={course.progress} label={`Progress in ${course.title}`} className="mt-2" />
                <p className="mt-1.5 text-[0.8125rem] text-slate-500">Taught by {course.instructor}</p>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Learning time" description="Per day, last 7 days"><WeekChart days={child.activity} /></Card>
        <Card title="Still to hand in" flush>
          {child.assignments.length === 0 && <EmptyState title="Nothing is open" />}
          <ul className="divide-y divide-line">
            {child.assignments.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm">
                <span className="min-w-0"><span className="block font-medium text-slate-900 truncate">{item.title}</span><span className="block text-[0.8125rem] text-slate-500">{item.courseTitle}</span></span>
                {item.isReturned ? <Badge tone="warning">Returned for changes</Badge> : item.isPastDue ? <Badge tone="bad">Overdue</Badge> : <span className="shrink-0 text-[0.8125rem] text-slate-500">{item.dueAt ? `Due ${formatDateTime(item.dueAt)}` : "No due date"}</span>}
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Latest results" flush>
          {child.results.length === 0 && <EmptyState title="No results yet" />}
          <ul className="divide-y divide-line">{child.results.map((item) => <Result key={`${item.kind}-${item.title}-${item.at}`} item={item} />)}</ul>
        </Card>
      </div>
      <ConfirmationModal
        isOpen={asking}
        onClose={() => setAsking(false)}
        onConfirm={unlink}
        isDanger
        title="End this link?"
        confirmText="End the link"
        message={`You will no longer see the progress of ${child.name}. To link again you need a new code.`}
      />
    </div>
  );
};

export default ChildProgress;
