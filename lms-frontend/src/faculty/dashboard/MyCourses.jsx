import { useEffect, useState } from "react";
import { Archive, BookOpen, FilePen, Globe, Pencil, Plus, Search, Star, Trash2 } from "lucide-react";
import ConfirmationModal from "../../components/common/ConfirmationModal";
import CourseCover from "../../components/common/CourseCover";
import CourseRating from "../../components/common/CourseRating";
import CustomSelect from "../../components/common/CustomSelect";
import Modal from "../../components/common/Modal";
import { Badge, Button, EmptyState, Notice, PageHeader, Spinner } from "../../components/ui";
import { DataTable, RowMenu, Td } from "../../components/ui/DataTable";
import { toast } from "../../components/ui/toast";
import CourseReviews from "../../student/components/reviews/CourseReviews";
import { formatCategory, formatLevel, priceOf } from "../../utils/courseText";
import facultyApi from "../../utils/facultyApi";
import { formatMoney } from "../../utils/formatMoney";

const STATUS = {
  draft: { label: "Draft", tone: "neutral" },
  pending_review: { label: "In review", tone: "warning" },
  published: { label: "Published", tone: "good" },
  archived: { label: "Archived", tone: "neutral" },
};
const CHANGES = [
  { status: "published", label: "Publish", icon: Globe, message: "Students can find and join it, depending on its visibility." },
  { status: "draft", label: "Back to draft", icon: FilePen, message: "New students can no longer find it. Those who joined keep it." },
  { status: "archived", label: "Archive", icon: Archive, message: "It is hidden from new students. Those who joined keep it." },
];

const MyCourses = ({ setActiveTab, setEditingCourse }) => {
  const [courses, setCourses] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [asking, setAsking] = useState(null); // { course, change } or { course, remove: true }
  const [reviewsOf, setReviewsOf] = useState(null);

  const load = () =>
    facultyApi
      .getMyCourses()
      .then((result) => {
        setCourses(result.data || result || []);
        setError("");
      })
      .catch((err) => setError(err?.message || "Your courses could not be loaded."));
  useEffect(() => {
    load();
  }, []);

  const open = (course) => {
    setEditingCourse(course);
    setActiveTab("course-create");
  };

  const confirm = async () => {
    const { course, change, remove } = asking;
    setAsking(null);
    try {
      if (remove) {
        await facultyApi.deleteCourse(course.id);
        setCourses((list) => list.filter((item) => item.id !== course.id));
        toast.success(`${course.title} was deleted`);
      } else {
        await facultyApi.updateCourse(course.id, { status: change.status });
        setCourses((list) => list.map((item) => (item.id === course.id ? { ...item, status: change.status } : item)));
        toast.success(`${course.title} is now ${STATUS[change.status].label.toLowerCase()}`);
      }
    } catch (err) {
      toast.error(err?.message || "That did not work. Please try again.");
    }
  };

  const words = search.toLowerCase().trim();
  const shown = (courses || []).filter((course) => (!status || course.status === status) && `${course.title} ${course.description || ""}`.toLowerCase().includes(words));

  return (
    <>
      <PageHeader title="Courses" description="Everything you teach, published or still in the making.">
        <Button variant="primary" icon={Plus} onClick={() => open(null)}>New course</Button>
      </PageHeader>
      {error && <Notice className="mb-5" action={<button onClick={load} className="font-semibold underline">Try again</button>}>{error}</Notice>}
      {!courses && !error && <Spinner label="Loading your courses" />}
      {courses?.length === 0 && (
        <div className="card"><EmptyState icon={BookOpen} title="Create your first course" description="Add lessons, videos and documents, then publish it when you are ready."><Button variant="primary" icon={Plus} onClick={() => open(null)}>New course</Button></EmptyState></div>
      )}
      {courses?.length > 0 && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap gap-2.5 p-3.5 border-b border-line">
            <div className="relative flex-1 min-w-56">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
              <input type="search" aria-label="Search your courses" placeholder="Search your courses" value={search} onChange={(event) => setSearch(event.target.value)} className="input pl-9" />
            </div>
            <CustomSelect aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value)} options={[{ value: "", label: "Every status" }, ...Object.entries(STATUS).map(([value, { label }]) => ({ value, label }))]} className="w-44" />
          </div>
          {shown.length === 0 ? (
            <EmptyState title="No course matches" description="Try another word or status." />
          ) : (
            <DataTable label="Your courses" columns={[{ title: "Course" }, { title: "Status", hide: "sm" }, { title: "Students", right: true, hide: "md" }, { title: "Reviews", hide: "lg" }, { title: "Price", right: true, hide: "md" }, { title: "" }]}>
              {shown.map((course) => {
                const { isFree, now } = priceOf(course);
                const look = STATUS[course.status] || STATUS.draft;
                return (
                  <tr key={course.id} className="hover:bg-slate-50 transition-colors">
                    <Td>
                      <button onClick={() => open(course)} className="group flex items-center gap-4 text-left">
                        <CourseCover course={course} className="w-22 h-13 rounded-md shrink-0" />
                        <span className="min-w-0">
                          <span className="block font-semibold text-slate-900 group-hover:text-brand-600">{course.title}</span>
                          <span className="block mt-0.5 text-[0.8125rem] text-slate-500">{formatCategory(course.category)}, {formatLevel(course.level).toLowerCase()}</span>
                        </span>
                      </button>
                    </Td>
                    <Td hide="sm"><Badge tone={look.tone}>{look.label}</Badge></Td>
                    <Td right hide="md">{course.enrollmentCount || 0}</Td>
                    <Td hide="lg"><button onClick={() => setReviewsOf(course)} aria-label={`Reviews of ${course.title}`} className="hover:underline underline-offset-3"><CourseRating course={course} /></button></Td>
                    <Td right hide="md">{isFree ? "Free" : formatMoney(now)}</Td>
                    <Td right>
                      <RowMenu
                        label={`Actions for ${course.title}`}
                        items={[
                          { label: "Edit", icon: Pencil, onSelect: () => open(course) },
                          { label: "Reviews", icon: Star, onSelect: () => setReviewsOf(course) },
                          ...CHANGES.filter((change) => change.status !== course.status).map((change) => ({ label: change.label, icon: change.icon, onSelect: () => setAsking({ course, change }) })),
                          { label: "Delete", icon: Trash2, danger: true, onSelect: () => setAsking({ course, remove: true }) },
                        ]}
                      />
                    </Td>
                  </tr>
                );
              })}
            </DataTable>
          )}
        </div>
      )}

      {reviewsOf && <Modal title={`Reviews of ${reviewsOf.title}`} onClose={() => setReviewsOf(null)}><CourseReviews courseId={reviewsOf.id} /></Modal>}
      <ConfirmationModal
        isOpen={Boolean(asking)}
        onClose={() => setAsking(null)}
        onConfirm={confirm}
        title={asking?.remove ? "Delete this course?" : `${asking?.change?.label}: ${asking?.course.title}`}
        message={asking?.remove ? `${asking.course.title} is deleted with all its sections and lessons, also for the students in it. This cannot be undone.` : asking?.change?.message}
        confirmText={asking?.remove ? "Delete" : asking?.change?.label}
        isDanger={Boolean(asking?.remove)}
      />
    </>
  );
};

export default MyCourses;
