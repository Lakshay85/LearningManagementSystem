import { useEffect, useState } from "react";
import { ArrowLeft, BookOpen, Check, ChevronDown, CirclePlay, FileText, Lock } from "lucide-react";
import CourseCover from "../../components/common/CourseCover";
import CourseRating from "../../components/common/CourseRating";
import { Badge, Button, Card, EmptyState, Notice, Spinner } from "../../components/ui";
import { formatCategory, formatHours, formatLevel, priceOf } from "../../utils/courseText";
import { formatMoney } from "../../utils/formatMoney";
import { payForCourse } from "../../utils/paymentApi";
import studentApi from "../../utils/studentApi";
import CouponField from "../components/CouponField";
import LessonPreview from "../components/LessonPreview";
import CourseReviews from "../components/reviews/CourseReviews";

const ICONS = { video: CirclePlay, document: FileText };

const Section = ({ section, open, onToggle, onPreview }) => (
  <li>
    <button onClick={onToggle} aria-expanded={open} className="w-full flex items-center gap-3 px-5 py-3.5 text-left hover:bg-slate-50 transition-colors">
      <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden="true" />
      <span className="flex-1 text-sm font-semibold text-slate-900">{section.title}</span>
      <span className="text-[0.8125rem] text-slate-500">{section.contents.length} {section.contents.length === 1 ? "lesson" : "lessons"}</span>
    </button>
    {open && (
      <ul className="pb-2">
        {section.contents.map((content) => {
          const Icon = ICONS[content.contentType] || BookOpen;
          return (
            <li key={content.id} className="flex items-center gap-3 pl-12 pr-5 py-2 text-sm">
              <Icon className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              <span className="flex-1 min-w-0 truncate text-slate-700">{content.title}</span>
              {content.estimatedMinutes > 0 && <span className="text-[0.8125rem] text-slate-500 tnum">{content.estimatedMinutes} min</span>}
              {content.isPreview ? <button onClick={() => onPreview(content)} className="link w-16 text-right">Preview</button> : <span className="w-16 grid justify-end text-slate-400"><Lock className="w-3.5 h-3.5" aria-label="Opens when you join" /></span>}
            </li>
          );
        })}
      </ul>
    )}
  </li>
);

/** Everything a student wants to know before joining a course */
const CourseDetails = ({ course, enrolled, onBack, onOpen, onEnrolled }) => {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(new Set());
  const [preview, setPreview] = useState(null);
  const [quote, setQuote] = useState(null); // the price with a coupon
  const [enrolling, setEnrolling] = useState(false);
  const [enrollError, setEnrollError] = useState("");

  useEffect(() => {
    studentApi
      .getCourseContentSummary(course.id)
      .then((result) => {
        setSummary(result);
        setOpen(new Set(result.sections?.slice(0, 1).map((section) => section.id)));
      })
      .catch((err) => setError(err?.message || "The lessons could not be loaded."));
  }, [course.id]);

  const toggle = (id) => {
    const next = new Set(open);
    if (!next.delete(id)) next.add(id);
    setOpen(next);
  };

  const { isFree, now, before } = priceOf(course);
  const price = quote ? quote.amountPaise : now;
  const fullPrice = quote ? quote.pricePaise : before;
  const mustPay = !isFree && price > 0;

  const handleEnroll = async () => {
    try {
      setEnrolling(true);
      setEnrollError("");
      if (isFree) await studentApi.enrollInCourse(course.id);
      else await payForCourse(course, quote?.couponCode);
      await onEnrolled();
    } catch (err) {
      if (!err?.cancelled) setEnrollError(err?.message || "You could not be added to the course. Please try again.");
      setEnrolling(false);
    }
  };

  const goals = String(course.learningObjectives || "").split(/[\n,;]+/).map((goal) => goal.trim()).filter(Boolean);
  const facts = [
    ["Level", formatLevel(course.level)],
    ["Length", formatHours(summary?.totalEstimatedMinutes || course.estimatedDuration)],
    ["Lessons", summary?.sections?.reduce((sum, section) => sum + section.contents.length, 0) ?? ""],
    ["Students", course.enrollmentCount || 0],
  ];

  return (
    <>
      <button onClick={onBack} className="inline-flex items-center gap-1.5 mb-5 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="w-4 h-4" aria-hidden="true" /> Course catalogue</button>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_21rem] gap-8 items-start">
        <div className="min-w-0 space-y-8">
          <header>
            <p className="text-sm text-slate-500">{formatCategory(course.category)}</p>
            <h1 className="mt-1 text-3xl leading-tight font-bold">{course.title}</h1>
            <p className="mt-3 text-lg text-slate-600 text-pretty max-w-2xl">{course.subtitle || course.description}</p>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600">
              <span>Taught by <span className="font-medium text-slate-900">{course.instructor?.firstName} {course.instructor?.lastName}</span></span>
              <CourseRating course={course} />
            </div>
          </header>

          {goals.length > 0 && (
            <Card title="What you will learn">
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-sm text-slate-700">
                {goals.map((goal) => <li key={goal} className="flex gap-2.5"><Check className="w-4 h-4 mt-0.5 text-emerald-600 shrink-0" aria-hidden="true" /> {goal}</li>)}
              </ul>
            </Card>
          )}

          <Card title="Lessons" flush action={summary?.sections?.length > 1 && <button onClick={() => setOpen(open.size ? new Set() : new Set(summary.sections.map((s) => s.id)))} className="link text-sm">{open.size ? "Close all" : "Open all"}</button>}>
            {error && <div className="p-5"><Notice>{error}</Notice></div>}
            {!summary && !error && <Spinner label="Loading the lessons" />}
            {summary?.sections?.length === 0 && <EmptyState icon={BookOpen} title="No lessons yet" description="The teacher has not added any so far." />}
            <ul className="divide-y divide-line">
              {summary?.sections?.map((section) => <Section key={section.id} section={section} open={open.has(section.id)} onToggle={() => toggle(section.id)} onPreview={setPreview} />)}
            </ul>
          </Card>

          {course.description && course.subtitle && (
            <section>
              <h2 className="text-base font-semibold">About this course</h2>
              <p className="mt-2 text-slate-700 whitespace-pre-line text-pretty max-w-2xl">{course.description}</p>
              {course.prerequisites && <p className="mt-3 text-sm text-slate-600"><span className="font-medium text-slate-900">You should know:</span> {course.prerequisites}</p>}
            </section>
          )}

          <section>
            <h2 className="text-base font-semibold mb-3">Reviews</h2>
            <CourseReviews courseId={course.id} />
          </section>
        </div>

        <aside className="card overflow-hidden lg:sticky lg:top-0 order-first lg:order-none">
          <CourseCover course={course} className="block w-full aspect-video" />
          <div className="p-5">
            {enrolled ? (
              <>
                <Badge tone="good" icon={Check}>You are in this course</Badge>
                <Button variant="primary" size="lg" className="w-full mt-4" onClick={onOpen}>Open the course</Button>
              </>
            ) : (
              <>
                <p className="text-2xl font-bold tnum">
                  {isFree ? "Free" : formatMoney(price)}
                  {fullPrice > price && <s className="ml-2 text-base font-normal text-slate-500">{formatMoney(fullPrice)}</s>}
                </p>
                <Button variant="primary" size="lg" loading={enrolling} className="w-full mt-4" onClick={handleEnroll}>{mustPay ? "Buy and join" : "Join the course"}</Button>
                {enrollError && <Notice className="mt-3">{enrollError}</Notice>}
                {!isFree && <div className="mt-4"><CouponField courseId={course.id} quote={quote} onQuote={setQuote} /></div>}
              </>
            )}
            <dl className="mt-5 pt-1 border-t border-line text-sm">
              {facts.map(([label, value]) => <div key={label} className="flex justify-between py-2"><dt className="text-slate-500">{label}</dt><dd className="font-medium text-slate-900 tnum">{value}</dd></div>)}
            </dl>
          </div>
        </aside>
      </div>
      {preview && <LessonPreview lesson={preview} onClose={() => setPreview(null)} />}
    </>
  );
};

export default CourseDetails;
