import { useEffect, useState } from "react";
import { ArrowLeft, Award, Loader2 } from "lucide-react";
import WeekChart from "../student/components/WeekChart";
import ConfirmationModal from "../components/common/ConfirmationModal";
import familyApi from "../utils/familyApi";
import { formatDateTime, formatLearningTime } from "../utils/formatTime";

const Panel = ({ title, children, className = "" }) => (
  <section className={`bg-white rounded-3xl border border-slate-100 shadow-sm p-6 ${className}`}>
    <h2 className="text-base font-bold text-slate-900 mb-4">{title}</h2>
    {children}
  </section>
);

const Fact = ({ label, value }) => (
  <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-5">
    <p className="text-2xl font-bold text-slate-900">{value}</p>
    <p className="text-sm text-slate-600 mt-0.5">{label}</p>
  </div>
);

const Result = ({ item }) => (
  <li className="py-3">
    <div className="flex items-start justify-between gap-4">
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-900">{item.title}</span>
        <span className="block text-xs text-slate-500">{item.kind === "quiz" ? "Quiz" : "Assignment"} in {item.courseTitle}, {formatDateTime(item.at)}</span>
      </span>
      <span className={`text-sm font-bold shrink-0 ${item.passed === false ? "text-rose-700" : "text-slate-900"}`}>
        {item.kind === "quiz" ? `${Math.round(item.percent)}%${item.passed ? "" : ", not passed"}` : `${item.points} of ${item.maxPoints}`}
      </span>
    </div>
    {item.feedback && <p className="text-sm text-slate-700 mt-2 pl-3 border-l-2 border-slate-200 whitespace-pre-wrap">{item.feedback}</p>}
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

  return (
    <div className="max-w-6xl mx-auto">
      <button onClick={onBack} className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 mb-4"><ArrowLeft className="w-4 h-4" /> All children</button>
      {error && <p role="alert" className="text-sm text-red-700 mb-4">{error}</p>}
      {!child && !error && <Loader2 aria-label="Loading" className="w-8 h-8 text-indigo-600 animate-spin mx-auto my-16" />}
      {child && (
        <>
          <h1 className="text-2xl font-bold text-slate-900 mb-6">{child.name}</h1>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <Fact label="Learned in the last 7 days" value={formatLearningTime(child.summary.secondsThisWeek)} />
            <Fact label={child.streakDays === 1 ? "Day in a row" : "Days in a row"} value={child.streakDays} />
            <Fact label="Average quiz score" value={child.summary.averageQuizScore === null ? "None yet" : `${child.summary.averageQuizScore}%`} />
            <Fact label="Live classes joined" value={child.attendance.held ? `${child.attendance.joined} of ${child.attendance.held}` : "None yet"} />
          </div>
          <div className="grid lg:grid-cols-2 gap-6">
            <Panel title="Courses">
              {child.courses.length === 0 && <p className="text-sm text-slate-500">Not enrolled in a course yet.</p>}
              <ul className="space-y-4">
                {child.courses.map((course) => (
                  <li key={course.courseId}>
                    <div className="flex items-center justify-between gap-4 text-sm">
                      <span className="font-semibold text-slate-900 truncate">{course.title}</span>
                      <span className="text-slate-600 shrink-0">{Math.round(course.progress)}%</span>
                    </div>
                    <div role="progressbar" aria-label={`Progress in ${course.title}`} aria-valuenow={Math.round(course.progress)} aria-valuemin={0} aria-valuemax={100} className="h-1.5 bg-slate-200 rounded-full mt-2 overflow-hidden">
                      <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${course.progress}%` }} />
                    </div>
                    <p className="text-xs text-slate-500 mt-1.5">
                      Taught by {course.instructor}
                      {course.certificateCode && (
                        <a href={`/certificate/${course.certificateCode}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 ml-2 font-semibold text-emerald-700 hover:underline"><Award className="w-3.5 h-3.5" /> Certificate</a>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title="Learning time per day"><WeekChart days={child.activity} /></Panel>
            <Panel title="Still to hand in">
              {child.assignments.length === 0 && <p className="text-sm text-slate-500">Nothing is open.</p>}
              <ul className="divide-y divide-slate-100 -my-3">
                {child.assignments.map((item) => (
                  <li key={item.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                    <span className="min-w-0">
                      <span className="block font-semibold text-slate-900 truncate">{item.title}</span>
                      <span className="block text-xs text-slate-500">{item.courseTitle}</span>
                    </span>
                    <span className={`text-xs font-semibold shrink-0 ${item.isPastDue || item.isReturned ? "text-rose-700" : "text-slate-600"}`}>
                      {item.isReturned ? "Returned for changes" : item.isPastDue ? "Overdue" : item.dueAt ? `Due ${formatDateTime(item.dueAt)}` : "No due date"}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title="Latest results">
              {child.results.length === 0 && <p className="text-sm text-slate-500">No results yet.</p>}
              <ul className="divide-y divide-slate-100 -my-3">{child.results.map((item) => <Result key={`${item.kind}-${item.title}-${item.at}`} item={item} />)}</ul>
            </Panel>
          </div>
          <button onClick={() => setAsking(true)} className="mt-8 text-sm font-semibold text-red-700 hover:underline">End the link to {child.name}</button>
          <ConfirmationModal
            isOpen={asking} onClose={() => setAsking(false)} onConfirm={unlink} isDanger
            title="End this link?" confirmText="End the link"
            message={`You will no longer see the progress of ${child.name}. To link again you need a new code.`}
          />
        </>
      )}
    </div>
  );
};

export default ChildProgress;
