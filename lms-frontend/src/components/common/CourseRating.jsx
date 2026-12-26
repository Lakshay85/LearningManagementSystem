import { Star } from "lucide-react";

/** The average on a course card. A course without reviews says so instead of showing zero stars. */
const CourseRating = ({ course }) => (
  <span className="inline-flex items-center gap-1 text-sm">
    <Star className={`w-4 h-4 ${course.ratingCount ? "text-amber-500 fill-current" : "text-slate-300"}`} aria-hidden="true" />
    {course.ratingCount ? (
      <>
        <span className="font-medium text-slate-900">{Number(course.averageRating).toFixed(1)}</span>
        <span className="text-slate-500">({course.ratingCount})</span>
      </>
    ) : (
      <span className="text-slate-500">No reviews yet</span>
    )}
  </span>
);

export default CourseRating;
