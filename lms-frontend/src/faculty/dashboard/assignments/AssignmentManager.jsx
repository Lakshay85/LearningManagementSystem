import { useCallback, useEffect, useState } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import ConfirmationModal from "../../../components/common/ConfirmationModal";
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
    <div className="max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Assignments</h1>
          <p className="text-sm text-gray-500 mt-1">Set work, collect files and give grades.</p>
        </div>
        <button
          onClick={() => setForm({})}
          disabled={!courseId}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50"
        >
          <Plus className="w-4 h-4" /> New assignment
        </button>
      </div>

      {courses?.length === 0 && <p className="text-sm text-gray-500 text-center py-16">Create a course first. Assignments belong to a course.</p>}
      {courses?.length > 0 && (
        <div className="mb-6">
          <label htmlFor="assignment-course" className="text-sm font-semibold text-gray-700 mr-3">Course</label>
          <select
            id="assignment-course"
            value={courseId}
            onChange={(event) => setCourseId(event.target.value)}
            className="px-3.5 py-2 text-sm rounded-xl border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
          </select>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-red-700 mb-4">{error}</p>}
      {courseId && !assignments && !error && <Loader2 aria-label="Loading" className="w-8 h-8 text-emerald-600 animate-spin mx-auto my-16" />}
      {assignments?.length === 0 && <p className="text-sm text-gray-500 text-center py-16">This course has no assignments yet.</p>}
      <ul className="space-y-3">
        {(assignments || []).map((assignment) => (
          <li key={assignment.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 flex flex-wrap items-center gap-4">
            <div className="flex-1 min-w-48">
              <p className="font-semibold text-gray-900">
                {assignment.title}
                {!assignment.publishedAt && <span className="ml-2 text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800">Draft</span>}
              </p>
              <p className="text-sm text-gray-500 mt-0.5">
                {assignment.dueAt ? `Due ${formatDateTime(assignment.dueAt)}` : "No due date"} • {assignment.maxPoints} points
              </p>
            </div>
            {assignment.publishedAt && (
              <button onClick={() => setReviewing(assignment.id)} className="px-4 py-2 rounded-xl text-sm font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100">
                {assignment.toGrade > 0 ? `${assignment.toGrade} to grade` : `${assignment.handedIn} handed in`}
              </button>
            )}
            <button onClick={() => edit(assignment)} aria-label={`Edit ${assignment.title}`} className="p-2 rounded-lg text-gray-600 hover:bg-gray-100">
              <Pencil className="w-4 h-4" />
            </button>
            <button onClick={() => setDeleting(assignment)} aria-label={`Delete ${assignment.title}`} className="p-2 rounded-lg text-red-600 hover:bg-red-50">
              <Trash2 className="w-4 h-4" />
            </button>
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
