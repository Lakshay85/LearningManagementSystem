import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import assignmentApi from "../../../utils/assignmentApi";
import { formatDateTime } from "../../../utils/formatTime";
import AssignmentDetail from "./AssignmentDetail";
import AssignmentStatus from "./AssignmentStatus";

/** A course's assignments, or the one that is open */
const CourseAssignments = ({ courseId, initialAssignmentId = null, onChanged }) => {
  const [assignments, setAssignments] = useState(null);
  const [openId, setOpenId] = useState(initialAssignmentId);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      assignmentApi
        .listForCourse(courseId)
        .then((list) => {
          setAssignments(list);
          setError("");
        })
        .catch((err) => setError(err?.message || "The assignments could not be loaded.")),
    [courseId]
  );

  useEffect(() => {
    load();
  }, [load]);

  if (openId) {
    return (
      <AssignmentDetail
        key={openId}
        assignmentId={openId}
        onBack={() => setOpenId(null)}
        onChanged={() => {
          load();
          onChanged?.();
        }}
      />
    );
  }
  if (error) return <p role="alert" className="text-sm text-red-700 text-center py-12">{error}</p>;
  if (!assignments) return <Loader2 aria-label="Loading assignments" className="w-8 h-8 text-brand-600 animate-spin mx-auto my-16" />;
  if (assignments.length === 0) {
    return <p className="text-sm text-slate-500 text-center py-16">Your teacher has not set any assignments yet.</p>;
  }

  return (
    <div className="max-w-3xl mx-auto">
      <h2 className="text-lg font-bold text-slate-900 mb-4">Assignments</h2>
      <ul className="space-y-3">
        {assignments.map((assignment) => (
          <li key={assignment.id}>
            <button
              onClick={() => setOpenId(assignment.id)}
              className="w-full text-left bg-surface rounded-2xl border border-slate-100 shadow-sm p-5 flex items-center gap-4 hover:border-slate-300 transition-colors"
            >
              <span className="flex-1 min-w-0">
                <span className="block font-semibold text-slate-900 truncate">{assignment.title}</span>
                <span className="block text-sm text-slate-500 mt-0.5">
                  {assignment.dueAt ? `Due ${formatDateTime(assignment.dueAt)}` : "No due date"}
                </span>
              </span>
              <AssignmentStatus assignment={assignment} />
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default CourseAssignments;
