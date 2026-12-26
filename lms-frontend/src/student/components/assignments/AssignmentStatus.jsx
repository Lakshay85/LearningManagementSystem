/** The student's standing in one assignment, as a badge */
const AssignmentStatus = ({ assignment }) => {
  const { submission } = assignment;
  let label = "To do";
  let style = "bg-brand-50 text-brand-700";
  if (submission?.status === "graded") {
    label = `${submission.points} of ${assignment.maxPoints} points`;
    style = "bg-emerald-50 text-emerald-800";
  } else if (submission?.status === "returned") {
    label = "Returned for changes";
    style = "bg-amber-50 text-amber-800";
  } else if (submission) {
    label = submission.isLate ? "Handed in late" : "Handed in";
    style = "bg-slate-100 text-slate-700";
  } else if (assignment.isPastDue) {
    label = assignment.canSubmit ? "Overdue" : "Closed";
    style = "bg-red-50 text-red-800";
  }
  return <span className={`text-xs font-semibold px-3 py-1 rounded-full whitespace-nowrap ${style}`}>{label}</span>;
};

export default AssignmentStatus;
