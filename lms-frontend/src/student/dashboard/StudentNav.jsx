import { Progress } from "../../components/ui";

/** The student's own courses, below the main navigation */
const StudentNav = ({ courses, loading, selectedId, onOpen, onBrowse }) => (
  <div>
    <p className="px-3 mb-1.5 text-xs text-[#7a87a1]">My courses</p>
    {loading && courses.length === 0 && <p className="px-3 py-2 text-sm text-[#8d9ab3]">Loading</p>}
    {!loading && courses.length === 0 && (
      <button onClick={onBrowse} className="w-full px-3 py-2 rounded-lg text-left text-sm text-[#a9b4c9] hover:bg-white/6 hover:text-white">Choose your first course</button>
    )}
    <ul className="space-y-0.5">
      {courses.map((enrollment) => {
        const active = selectedId === enrollment.courseId;
        const title = enrollment.course?.title || "Untitled course";
        const percent = Math.round(Number(enrollment.progress) || 0);
        return (
          <li key={enrollment.id}>
            <button onClick={() => onOpen(enrollment)} aria-current={active ? "page" : undefined} className={`w-full px-3 py-2 rounded-lg text-left ${active ? "bg-white/12" : "hover:bg-white/6"}`}>
              <span className={`block text-sm truncate ${active ? "text-white font-medium" : "text-[#c5cede]"}`}>{title}</span>
              <span className="flex items-center gap-2.5 mt-1.5">
                <Progress value={percent} label={`Progress in ${title}`} className="flex-1 h-1! bg-white/12!" />
                <span className="w-8 text-right text-xs text-[#8d9ab3] tnum">{percent}%</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  </div>
);

export default StudentNav;
