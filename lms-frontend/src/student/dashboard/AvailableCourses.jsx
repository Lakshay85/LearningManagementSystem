import { useCallback, useEffect, useRef, useState } from "react";
import { Search, SearchX } from "lucide-react";
import CourseCover from "../../components/common/CourseCover";
import CourseRating from "../../components/common/CourseRating";
import CustomSelect from "../../components/common/CustomSelect";
import { Badge, Button, EmptyState, Notice, PageHeader, Skeleton } from "../../components/ui";
import { CATEGORIES, formatCategory, formatLevel, LEVELS, priceOf } from "../../utils/courseText";
import { formatMoney } from "../../utils/formatMoney";
import studentApi from "../../utils/studentApi";
import CourseDetails from "./CourseDetails";

const PAGE_SIZE = 12;

const Price = ({ course }) => {
  const { isFree, now, before } = priceOf(course);
  if (isFree) return <span className="font-semibold text-slate-900">Free</span>;
  return (
    <span className="font-semibold text-slate-900 tnum">
      {formatMoney(now)}
      {before && <s className="ml-1.5 text-[0.8125rem] font-normal text-slate-500">{formatMoney(before)}</s>}
    </span>
  );
};

const CourseCard = ({ course, enrolled, onOpen }) => (
  <li>
    <button onClick={onOpen} className="card card-link w-full h-full flex flex-col overflow-hidden text-left">
      <CourseCover course={course} className="w-full aspect-[16/9]" />
      <span className="flex-1 flex flex-col p-4">
        <span className="text-[0.8125rem] text-slate-500">{formatCategory(course.category)}</span>
        <span className="mt-1 font-semibold leading-snug text-slate-900 line-clamp-2">{course.title}</span>
        <span className="mt-1.5 text-sm text-slate-500 line-clamp-2">{course.subtitle || course.description}</span>
        <span className="mt-3 text-[0.8125rem] text-slate-600">
          {course.instructor?.firstName} {course.instructor?.lastName}
        </span>
        <span className="mt-auto pt-4 flex items-center justify-between gap-2 text-sm">
          <CourseRating course={course} />
          {enrolled ? <Badge tone="good">Joined</Badge> : <Price course={course} />}
        </span>
      </span>
    </button>
  </li>
);

const AvailableCourses = ({ enrolledIds, onEnrollSuccess, onOpenCourse }) => {
  const [courses, setCourses] = useState(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [level, setLevel] = useState("");
  const [selected, setSelected] = useState(null);
  const latest = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 350);
    return () => clearTimeout(timer);
  }, [typed]);

  const load = useCallback(
    (number) => {
      const request = ++latest.current; // a slow answer to an old search must not replace a newer one
      const params = { page: number, limit: PAGE_SIZE, ...(search && { search }), ...(category && { category }), ...(level && { level }) };
      return studentApi
        .getPublishedCourses(params)
        .then((result) => {
          if (request !== latest.current) return;
          setCourses((before) => (number === 1 ? result.courses || [] : [...(before || []), ...(result.courses || [])]));
          setTotal(result.total || 0);
          setHasMore(Boolean(result.hasMore));
          setPage(number);
          setError("");
        })
        .catch((err) => request === latest.current && setError(err?.message || "The courses could not be loaded."));
    },
    [search, category, level]
  );
  useEffect(() => {
    load(1);
  }, [load]);

  const loadMore = async () => {
    setLoadingMore(true);
    await load(page + 1);
    setLoadingMore(false);
  };
  const clear = () => {
    setTyped("");
    setSearch("");
    setCategory("");
    setLevel("");
  };
  const filtered = search || category || level;

  if (selected) {
    return (
      <CourseDetails
        course={selected}
        enrolled={enrolledIds.has(selected.id)}
        onBack={() => setSelected(null)}
        onOpen={() => onOpenCourse(selected.id)}
        onEnrolled={async () => {
          await onEnrollSuccess();
          onOpenCourse(selected.id);
        }}
      />
    );
  }

  return (
    <>
      <PageHeader title="Course catalogue" description={courses ? `${total} ${total === 1 ? "course" : "courses"}${filtered ? " found" : " to choose from"}` : " "} />
      <div className="flex flex-wrap gap-2.5 mb-6">
        <div className="relative flex-1 min-w-60">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
          <input type="search" value={typed} onChange={(event) => setTyped(event.target.value)} aria-label="Search courses" placeholder="Search by title or topic" className="input pl-9" />
        </div>
        <CustomSelect aria-label="Subject" value={category} onChange={(event) => setCategory(event.target.value)} options={[{ value: "", label: "All subjects" }, ...CATEGORIES.map((value) => ({ value, label: formatCategory(value) }))]} className="w-48" />
        <CustomSelect aria-label="Level" value={level} onChange={(event) => setLevel(event.target.value)} options={[{ value: "", label: "Any level" }, ...LEVELS.map((value) => ({ value, label: formatLevel(value) }))]} className="w-40" />
      </div>

      {error && <Notice className="mb-6" action={<button onClick={() => load(1)} className="font-semibold underline">Try again</button>}>{error}</Notice>}
      {!courses && !error && <div role="status" aria-label="Loading courses" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">{[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-80 rounded-2xl" />)}</div>}
      {courses?.length === 0 && (
        <div className="card">
          <EmptyState icon={SearchX} title={filtered ? "No course matches" : "No courses yet"} description={filtered ? "Try another word, subject or level." : "New courses appear here as soon as a teacher publishes them."}>
            {filtered && <Button onClick={clear}>Show all courses</Button>}
          </EmptyState>
        </div>
      )}
      {courses?.length > 0 && (
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {courses.map((course) => <CourseCard key={course.id} course={course} enrolled={enrolledIds.has(course.id)} onOpen={() => setSelected(course)} />)}
        </ul>
      )}
      {hasMore && <div className="flex justify-center mt-8"><Button loading={loadingMore} onClick={loadMore}>Show more courses</Button></div>}
    </>
  );
};

export default AvailableCourses;
