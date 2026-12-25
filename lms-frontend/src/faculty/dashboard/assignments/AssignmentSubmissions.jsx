import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import FileList from "../../../components/common/FileList";
import assignmentApi from "../../../utils/assignmentApi";
import { formatDateTime } from "../../../utils/formatTime";

const STATUS = {
  submitted: { label: "To grade", style: "bg-amber-50 text-amber-800" },
  returned: { label: "Returned", style: "bg-gray-100 text-gray-700" },
  graded: { label: "Graded", style: "bg-emerald-50 text-emerald-800" },
};

const GradePanel = ({ submission, maxPoints, onReviewed }) => {
  const [points, setPoints] = useState(submission.points === null ? "" : String(submission.points));
  const [feedback, setFeedback] = useState(submission.feedback || "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const run = async (request, done) => {
    try {
      setSaving(true);
      setMessage(null);
      await request();
      setMessage({ text: done });
      onReviewed();
    } catch (err) {
      setMessage({ isError: true, text: err?.message || "It could not be saved." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-white rounded-3xl border border-gray-100 shadow-sm p-8 space-y-6">
      <header>
        <h2 className="text-lg font-bold text-gray-900">{submission.studentName}</h2>
        <p className="text-sm text-gray-500">
          {submission.studentEmail} • handed in {formatDateTime(submission.submittedAt)}
          {submission.isLate && <span className="text-rose-700 font-medium"> • late</span>}
        </p>
      </header>
      {submission.text && <p className="text-sm text-gray-800 whitespace-pre-wrap break-words">{submission.text}</p>}
      <FileList files={submission.files} />
      <form
        className="border-t border-gray-100 pt-6 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => assignmentApi.grade(submission.id, Number(points), feedback), "Grade saved. The student was told.");
        }}
      >
        <div>
          <label htmlFor="feedback" className="block text-sm font-semibold text-gray-800 mb-1">Feedback</label>
          <textarea
            id="feedback" rows={4} maxLength={10000} value={feedback} onChange={(event) => setFeedback(event.target.value)}
            className="w-full px-3.5 py-2 text-sm rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="points" className="text-sm font-semibold text-gray-800">Points</label>
          <input
            id="points" type="number" required min={0} max={maxPoints} step="0.5" value={points}
            onChange={(event) => setPoints(event.target.value)}
            className="w-24 px-3 py-2 text-sm rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <span className="text-sm text-gray-500">of {maxPoints}</span>
          <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60">
            {submission.status === "graded" ? "Change grade" : "Save grade"}
          </button>
          <button
            type="button"
            disabled={saving || !feedback.trim()}
            title={feedback.trim() ? undefined : "Write feedback first, so the student knows what to change"}
            onClick={() => run(() => assignmentApi.returnForChanges(submission.id, feedback), "Returned. The student can hand in again.")}
            className="px-5 py-2 rounded-xl text-sm font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 disabled:opacity-50"
          >
            Return for changes
          </button>
        </div>
        {message && <p role={message.isError ? "alert" : "status"} className={`text-sm ${message.isError ? "text-red-700" : "text-emerald-700"}`}>{message.text}</p>}
      </form>
    </section>
  );
};

/** Everything handed in for one assignment, with a panel to grade it */
const AssignmentSubmissions = ({ assignmentId, onBack }) => {
  const [data, setData] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      assignmentApi
        .submissions(assignmentId)
        .then(setData)
        .catch((err) => setError(err?.message || "The submissions could not be loaded.")),
    [assignmentId]
  );

  useEffect(() => {
    load();
  }, [load]);

  const selected = data?.submissions.find((item) => item.id === selectedId) || data?.submissions[0];

  return (
    <div className="max-w-6xl mx-auto">
      <button onClick={onBack} className="inline-flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-gray-900 mb-4">
        <ArrowLeft className="w-4 h-4" /> All assignments
      </button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!data && !error && <Loader2 aria-label="Loading" className="w-8 h-8 text-emerald-600 animate-spin mx-auto my-16" />}
      {data && (
        <>
          <h1 className="text-2xl font-bold text-gray-900 mb-6">{data.assignment.title}</h1>
          <div className="grid grid-cols-1 lg:grid-cols-[18rem_minmax(0,1fr)] gap-6 items-start">
            <div className="space-y-6">
              <section className="bg-white rounded-3xl border border-gray-100 shadow-sm p-4">
                <h2 className="text-sm font-semibold text-gray-900 px-2 mb-2">Handed in ({data.submissions.length})</h2>
                {data.submissions.length === 0 && <p className="text-sm text-gray-500 px-2 pb-2">Nothing yet.</p>}
                <ul>
                  {data.submissions.map((item) => (
                    <li key={item.id}>
                      <button
                        onClick={() => setSelectedId(item.id)}
                        aria-current={item === selected ? "true" : undefined}
                        className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 ${item === selected ? "bg-emerald-50" : "hover:bg-gray-50"}`}
                      >
                        <span className="text-sm font-medium text-gray-900 truncate">{item.studentName}</span>
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full shrink-0 ${STATUS[item.status].style}`}>
                          {item.status === "graded" ? `${item.points}/${data.assignment.maxPoints}` : STATUS[item.status].label}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
              {data.missing.length > 0 && (
                <section className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6">
                  <h2 className="text-sm font-semibold text-gray-900 mb-2">Not handed in ({data.missing.length})</h2>
                  <ul className="space-y-1 text-sm text-gray-600">
                    {data.missing.map((student) => <li key={student.id} title={student.email}>{student.name}</li>)}
                  </ul>
                </section>
              )}
            </div>
            {selected ? (
              <GradePanel
                key={`${selected.id}-${selected.submittedAt}`}
                submission={selected}
                maxPoints={data.assignment.maxPoints}
                onReviewed={() => {
                  setSelectedId(selected.id); // stay on this student when the list changes its order
                  load();
                }}
              />
            ) : (
              <p className="text-sm text-gray-500 text-center py-16">Submissions appear here when students hand in their work.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default AssignmentSubmissions;
