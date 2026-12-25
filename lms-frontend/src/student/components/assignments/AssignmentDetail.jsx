import { useEffect, useState } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import FileList, { FilePicker } from "../../../components/common/FileList";
import assignmentApi from "../../../utils/assignmentApi";
import { formatDateTime } from "../../../utils/formatTime";
import AssignmentStatus from "./AssignmentStatus";

const HandInForm = ({ assignment, onHandedIn, onCancel }) => {
  const { submission } = assignment;
  const [text, setText] = useState(submission?.text || "");
  const [kept, setKept] = useState(submission?.files || []);
  const [added, setAdded] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const isEmpty = !text.trim() && kept.length + added.length === 0;

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      setSending(true);
      setError("");
      onHandedIn(await assignmentApi.handIn(assignment.id, { text, keep: kept.map((file) => file.id), files: added }));
    } catch (err) {
      setError(err?.message || "Your work could not be handed in. Please try again.");
      setSending(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="answer" className="block text-sm font-semibold text-gray-900 mb-2">Your answer</label>
        <textarea
          id="answer"
          rows={8}
          maxLength={50000}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="w-full px-4 py-3 text-sm rounded-2xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>
      <FileList
        files={[...kept, ...added]}
        onRemove={(file) =>
          file.id ? setKept(kept.filter((item) => item !== file)) : setAdded(added.filter((item) => item !== file))
        }
      />
      <div>
        <FilePicker id="homework-files" label="Add files" disabled={sending} onPick={(files) => setAdded([...added, ...files])} />
        <p className="text-xs text-gray-500 mt-2">Up to 5 files of 20 MB each: PDF, Office, images, code or ZIP.</p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={sending || isEmpty}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50"
        >
          {sending && <Loader2 className="w-4 h-4 animate-spin" />}
          {submission ? "Hand in new version" : "Hand in"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={sending} className="px-4 py-2.5 text-sm font-semibold text-gray-600 hover:text-gray-900">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
};

/** One assignment: what to do, the student's work, and the teacher's feedback */
const AssignmentDetail = ({ assignmentId, onBack, onChanged }) => {
  const [assignment, setAssignment] = useState(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    assignmentApi
      .get(assignmentId)
      .then(setAssignment)
      .catch((err) => setError(err?.message || "The assignment could not be loaded."));
  }, [assignmentId]);

  const back = (
    <button onClick={onBack} className="inline-flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-gray-900 mb-4">
      <ArrowLeft className="w-4 h-4" /> All assignments
    </button>
  );
  if (error) return <div className="max-w-3xl mx-auto">{back}<p role="alert" className="text-sm text-red-700">{error}</p></div>;
  if (!assignment) return <Loader2 aria-label="Loading" className="w-8 h-8 text-indigo-600 animate-spin mx-auto my-16" />;

  const { submission } = assignment;
  const showForm = assignment.canSubmit && (!submission || submission.status === "returned" || editing);

  return (
    <div className="max-w-3xl mx-auto">
      {back}
      <article className="bg-white rounded-3xl border border-gray-100 shadow-sm p-8 space-y-6">
        <header>
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-xl font-bold text-gray-900">{assignment.title}</h2>
            <AssignmentStatus assignment={assignment} />
          </div>
          <p className="text-sm text-gray-500 mt-1">
            {assignment.dueAt ? `Due ${formatDateTime(assignment.dueAt)}` : "No due date"} • {assignment.maxPoints} points
            {assignment.dueAt && (assignment.allowLate ? " • Late work is accepted" : " • No late work")}
          </p>
        </header>

        {assignment.instructions && <p className="text-sm text-gray-800 whitespace-pre-wrap break-words">{assignment.instructions}</p>}
        <FileList files={assignment.files} />

        {submission?.feedback && (
          <section className={`rounded-2xl p-5 ${submission.status === "returned" ? "bg-amber-50" : "bg-emerald-50"}`}>
            <h3 className="text-sm font-semibold text-gray-900">Feedback from your teacher</h3>
            <p className="text-sm text-gray-800 mt-1 whitespace-pre-wrap break-words">{submission.feedback}</p>
          </section>
        )}

        <section className="border-t border-gray-100 pt-6">
          {showForm ? (
            <HandInForm
              assignment={assignment}
              onCancel={editing ? () => setEditing(false) : undefined}
              onHandedIn={(updated) => {
                setAssignment(updated);
                setEditing(false);
                onChanged?.();
              }}
            />
          ) : submission ? (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-gray-900">
                Your work, handed in {formatDateTime(submission.submittedAt)}
              </h3>
              {submission.text && <p className="text-sm text-gray-800 whitespace-pre-wrap break-words">{submission.text}</p>}
              <FileList files={submission.files} />
              {assignment.canSubmit && (
                <button onClick={() => setEditing(true)} className="text-sm font-semibold text-indigo-700 hover:underline">
                  Change your work
                </button>
              )}
            </div>
          ) : (
            <p className="text-sm text-gray-600">The due date has passed, and this assignment does not accept late work. Your teacher can open it again.</p>
          )}
        </section>
      </article>
    </div>
  );
};

export default AssignmentDetail;
