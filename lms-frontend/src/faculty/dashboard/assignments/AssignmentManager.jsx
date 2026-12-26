import { useCallback, useEffect, useState } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import ConfirmationModal from "../../../components/common/ConfirmationModal";
import { Badge, IconButton } from "../../../components/ui";
import assignmentApi from "../../../utils/assignmentApi";
import facultyApi from "../../../utils/facultyApi";
import { formatDateTime } from "../../../utils/formatTime";
import AssignmentForm from "./AssignmentForm";
import AssignmentSubmissions from "./AssignmentSubmissions";

/** The teacher's assignments, one course at a time */
const AssignmentManager = () => {
  const [courses, setCourses] = useState(null);
  const [courseId, setCourseId] = useState("");
  // Kept per course, so a slow answer for one course never shows up under another
  const [lists, setLists] = useState({});
  const assignments = lists[courseId];
  const [form, setForm] = useState(null); // { assignment } while the form is open
  const [reviewing, setReviewing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    facultyApi
      .getMyCourses()
      .then((list) => {
        setCourses(list);
        if (list.length > 0) setCourseId(list[0].id);
      })
      .catch((err) => setError(err?.message || "Your courses could not be loaded."));
  }, []);

  const load = useCallback(() => {
    if (!courseId) return Promise.resolve();
    return assignmentApi
      .listForCourse(courseId)
      .then((list) => {
        setLists((current) => ({ ...current, [courseId]: list }));
        setError("");
      })
      .catch((err) => setError(err?.message || "The assignments could not be loaded."));
  }, [courseId]);

  useEffect(() => {
    load();
  }, [load]);

  if (reviewing) {
    return (
      <AssignmentSubmissions
        assignmentId={reviewing}
        onBack={() => {
          setReviewing(null);
          load();
        }}
      />
    );
  }

  const edit = async (assignment) => {
    try {
      const { assignment: withFiles } = await assignmentApi.submissions(assignment.id);
      setForm({ assignment: withFiles });
    } catch (err) {
      setError(err?.message || "The assignment could not be opened.");
    }
  };

  const remove = async () => {
    try {
      await assignmentApi.remove(deleting.id);
    } catch (err) {
      setError(err?.message || "The assignment could not be deleted.");
    }
    setDeleting(null);
    load();
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Assignments</h1>
          <p className="text-sm text-slate-500 mt-1">Set work, collect files and give grades.</p>
        </div>
        <button
          onClick={() => setForm({})}
          disabled={!courseId}
          className="btn btn-primary inline-flex"
        >
          <Plus className="w-4 h-4" /> New assignment
        </button>
      </div>

      {courses?.length === 0 && <p className="text-sm text-slate-500 text-center py-16">Create a course first. Assignments belong to a course.</p>}
      {courses?.length > 0 && (
        <div className="mb-6 max-w-sm">
          <label htmlFor="assignment-course" className="field-label">Course</label>
          <select
            id="assignment-course"
            value={courseId}
            onChange={(event) => setCourseId(event.target.value)}
            className="input"
          >
            {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
          </select>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-red-700 mb-4">{error}</p>}
      {courseId && !assignments && !error && <Loader2 aria-label="Loading" className="w-8 h-8 text-brand-600 animate-spin mx-auto my-16" />}
      {assignments?.length === 0 && <p className="text-sm text-slate-500 text-center py-16">This course has no assignments yet.</p>}
      <ul className="card divide-y divide-line empty:hidden">
        {(assignments || []).map((assignment) => (
          <li key={assignment.id} className="px-5 py-4 flex flex-wrap items-center gap-2">
            <div className="flex-1 min-w-48">
              <p className="font-semibold text-slate-900">
                {assignment.title}
                {!assignment.publishedAt && <Badge className="ml-2">Draft</Badge>}
              </p>
              <p className="text-sm text-slate-500 mt-0.5">
                {assignment.dueAt ? `Due ${formatDateTime(assignment.dueAt)}` : "No due date"}, {assignment.maxPoints} points
              </p>
            </div>
            {assignment.publishedAt && (
              <button onClick={() => setReviewing(assignment.id)} className={`btn btn-sm mr-1 ${assignment.toGrade > 0 ? "btn-primary" : "btn-secondary"}`}>
                {assignment.toGrade > 0 ? `${assignment.toGrade} to grade` : `${assignment.handedIn} handed in`}
              </button>
            )}
            <IconButton label={`Edit ${assignment.title}`} icon={Pencil} onClick={() => edit(assignment)} />
            <IconButton label={`Delete ${assignment.title}`} icon={Trash2} onClick={() => setDeleting(assignment)} />
          </li>
        ))}
      </ul>

      {form && (
        <AssignmentForm
          courseId={courseId}
          assignment={form.assignment}
          onClose={() => {
            setForm(null);
            load();
          }}
          onSaved={() => {
            setForm(null);
            load();
          }}
        />
      )}
      <ConfirmationModal
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
        title="Delete this assignment?"
        message={
          deleting?.handedIn
            ? `${deleting.title} has ${deleting.handedIn} submission${deleting.handedIn === 1 ? "" : "s"}. The students' work and grades are deleted too. This cannot be undone.`
            : `${deleting?.title} will be deleted. This cannot be undone.`
        }
        confirmText="Delete"
        isDanger
      />
    </div>
  );
};

export default AssignmentManager;
