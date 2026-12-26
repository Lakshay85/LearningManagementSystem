import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CircleCheckBig, Play, Sparkles, Star } from "lucide-react";
import Modal from "../../components/common/Modal";
import LessonQuestions from "../../components/discussion/LessonQuestions";
import { Button, Notice, Progress, Spinner, Tabs } from "../../components/ui";
import studentApi from "../../utils/studentApi";
import studyApi from "../../utils/studyApi";
import CourseAssignments from "../components/assignments/CourseAssignments";
import ChatInterface from "../components/ChatInterface";
import DocumentViewer from "../components/DocumentViewer";
import LessonList from "../components/lesson/LessonList";
import VideoPlayer from "../components/lesson/VideoPlayer";
import LiveClasses from "../components/LiveClasses";
import CourseReviews from "../components/reviews/CourseReviews";
import CourseStudy from "../components/study/CourseStudy";
import LessonSummary from "../components/study/LessonSummary";
import Transcript from "../components/study/Transcript";
import useLessonReporter from "../hooks/useLessonReporter";
import CourseQuizList from "./CourseQuizList";
import Quiz from "./Quiz";

const VIEWS = [
  { id: "lessons", label: "Lessons" },
  { id: "quizzes", label: "Quizzes" },
  { id: "assignments", label: "Assignments" },
  { id: "study", label: "Study" },
  { id: "classes", label: "Live classes" },
];

const LessonFooter = ({ content, done, next, onComplete, onNext, remaining }) => {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const markComplete = async () => {
    try {
      setSaving(true);
      setError("");
      await onComplete();
    } catch (err) {
      setError(err?.message || "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-t border-line bg-surface shrink-0">
      <div className="flex items-center gap-3 text-sm" aria-live="polite">
        {done ? (
          <span className="inline-flex items-center gap-2 font-medium text-emerald-700"><CircleCheckBig className="w-4.5 h-4.5" aria-hidden="true" /> Completed</span>
        ) : content.contentType === "quiz" ? (
          <span className="text-slate-500">Hand in the quiz to complete this lesson</span>
        ) : (
          <Button icon={Check} loading={saving} onClick={markComplete}>Mark as complete</Button>
        )}
        {error && <span role="alert" className="text-red-700">{error}</span>}
      </div>
      {next ? (
        <button onClick={() => onNext(next)} className="btn btn-primary max-w-full"><span className="truncate max-w-56">Next: {next.title}</span> <ArrowRight aria-hidden="true" /></button>
      ) : (
        remaining && <Button variant="primary" onClick={remaining.open}>{remaining.label}</Button>
      )}
    </div>
  );
};

const Welcome = ({ title, text, children }) => (
  <div className="min-h-full grid place-content-center justify-items-center px-6 py-16 text-center">
    <h2 className="text-2xl font-bold">{title}</h2>
    <p className="mt-2 text-slate-600 max-w-md text-pretty">{text}</p>
    {children && <div className="mt-6">{children}</div>}
  </div>
);

const TextLesson = ({ content }) => (
  <article className="max-w-[44rem] mx-auto px-5 sm:px-8 py-8 sm:py-10">
    <h2 className="text-2xl font-bold">{content.title}</h2>
    {content.description && <p className="mt-2 text-slate-500">{content.description}</p>}
    <div className="mt-6 text-[1.0625rem] leading-[1.75] text-slate-800 whitespace-pre-wrap break-words">{content.textContent || "This lesson has no text yet."}</div>
  </article>
);

const CourseViewer = ({ course: initialCourse, initialContentId, initialAssignmentId, initialView, onBack, onProgressChange }) => {
  const courseId = initialCourse.courseId || initialCourse.id;
  const [progress, setProgress] = useState(null);
  const [courseData, setCourseData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedContent, setSelectedContent] = useState(null);
  const [showChat, setShowChat] = useState(false);
  const [courseView, setCourseView] = useState("lessons"); // or "quizzes", "assignments", "study", "classes"
  const [sideTab, setSideTab] = useState("lessons"); // or "questions", "transcript", "summary"
  const [seek, setSeek] = useState(null); // { contentId, seconds }, a new object for every click
  const [aids, setAids] = useState({}); // transcript and study material by lesson id
  const [cardsToOpen, setCardsToOpen] = useState(null);
  const [showReviews, setShowReviews] = useState(false);

  const handleProgress = useCallback(
    (state) => {
      if (state.courseId !== courseId) return; // a late answer about the previous course
      setProgress(state);
      onProgressChange?.(state);
    },
    [courseId, onProgressChange]
  );
  const { playbackRef, report } = useLessonReporter(selectedContent, handleProgress);

  const refreshProgress = useCallback(
    () =>
      studentApi
        .getCourseProgress(courseId)
        .then(handleProgress)
        .catch((err) => console.warn("Progress not loaded:", err?.message)),
    [courseId, handleProgress]
  );

  useEffect(() => {
    const fetchCourseContent = async () => {
      try {
        setLoading(true);
        setError(null);
        // Reset selected content when course changes
        setSelectedContent(null);
        setCourseView(initialAssignmentId ? "assignments" : initialView || "lessons");
        setProgress(null);
        const [data] = await Promise.all([studentApi.getEnrolledCourseContent(courseId), refreshProgress()]);
        setCourseData(data);
        // Only open a lesson when asked to (Continue on the dashboard); otherwise the student chooses
        const lessons = data.sections.flatMap((section) => section.contents);
        setSelectedContent(lessons.find((lesson) => lesson.id === initialContentId) || null);
      } catch (err) {
        console.error("Failed to fetch course content:", err);
        setError("The course could not be loaded. Please try again.");
      } finally {
        setLoading(false);
      }
    };

    fetchCourseContent();
  }, [courseId, initialContentId, initialAssignmentId, initialView, refreshProgress]);

  const openLessonId = selectedContent?.contentType === "quiz" ? null : selectedContent?.id;
  const hasVideo = selectedContent?.contentType === "video";
  useEffect(() => {
    if (!openLessonId) return;
    // Extras: without them the lesson works as before
    Promise.allSettled([hasVideo ? studyApi.transcript(openLessonId) : null, studyApi.material(openLessonId)]).then(
      ([transcript, material]) =>
        setAids((current) => ({ ...current, [openLessonId]: { transcript: transcript.value, material: material.value } }))
    );
  }, [openLessonId, hasVideo]);

  const handleSelectContent = (content) => {
    setSelectedContent(content);
    setCourseView("lessons");
    setSeek(null);
  };

  /** Open a lesson a transcript, practice question or tutor answer points to, at the right moment */
  const openSource = ({ contentId, startSeconds }) => {
    const lesson = lessons.find((item) => item.id === contentId);
    if (!lesson) return;
    if (selectedContent?.id !== contentId) handleSelectContent(lesson);
    if (startSeconds != null) setSeek({ contentId, seconds: startSeconds });
  };
  const openCards = (contentId) => {
    setCardsToOpen(contentId);
    openView("study");
  };

  const lessons = courseData?.sections?.flatMap((section) => section.contents) || [];
  const isDone = (content) =>
    content.contentType === "quiz"
      ? Boolean(progress?.completedQuizIds.includes(content.quizId))
      : Boolean(progress?.lessons[content.id]?.completed);
  const nextLesson = selectedContent
    ? lessons[lessons.findIndex((lesson) => lesson.id === selectedContent.id) + 1]
    : null;
  const lastOpened = lessons.find((lesson) => lesson.id === progress?.lastContentId);
  const lessonToResume =
    lastOpened && !isDone(lastOpened) ? lastOpened : lessons.find((lesson) => !isDone(lesson));

  const openView = (view) => {
    setSelectedContent(null);
    setCourseView(view);
  };
  // Quizzes and assignments count towards the course but are not in the lesson list
  const lessonsDone = progress?.status === "active" && progress.totalItems > 0 && !lessonToResume;
  const remaining = !lessonsDone
    ? null
    : progress.quizzesLeft > 0
      ? { text: "The quiz is still open.", label: "Take the course quiz", open: () => openView("quizzes") }
      : { text: "There is work you have not handed in.", label: "Open assignments", open: () => openView("assignments") };

  const { transcript, material } = aids[selectedContent?.id] || {};
  const sideTabs = [
    { id: "lessons", label: "Lessons" },
    { id: "questions", label: "Questions" },
    ...(transcript ? [{ id: "transcript", label: "Transcript" }] : []),
    ...(material ? [{ id: "summary", label: "Summary" }] : []),
  ];
  // The next lesson may not have the tab that is open
  const openTab = selectedContent && sideTabs.some(({ id }) => id === sideTab) ? sideTab : "lessons";
  const seekHere = (seconds) => setSeek({ contentId: selectedContent.id, seconds });

  const lessonBody = () => {
    switch (selectedContent.contentType) {
      case "video":
        return (
          <>
            <VideoPlayer
              key={selectedContent.id}
              video={selectedContent.video}
              startAt={progress?.lessons[selectedContent.id]?.positionSeconds}
              seek={seek?.contentId === selectedContent.id ? seek : null}
              segments={transcript?.segments}
              playbackRef={playbackRef}
              onPause={() => report().catch(() => {})}
            />
            <div className="px-4 sm:px-6 py-5">
              <h2 className="text-xl font-semibold">{selectedContent.title}</h2>
              {selectedContent.description && <p className="mt-1.5 text-slate-600 max-w-3xl">{selectedContent.description}</p>}
            </div>
          </>
        );
      case "document":
        return <div className="h-full min-h-[70dvh]"><DocumentViewer key={selectedContent.id} document={selectedContent.document} content={selectedContent} /></div>;
      case "quiz":
        return <div className="p-4 sm:p-6"><Quiz quizId={selectedContent.quizId} onComplete={refreshProgress} /></div>;
      default:
        return <TextLesson content={selectedContent} />;
    }
  };

  const start = () => {
    if (progress?.status === "completed") return <Welcome title="You finished this course" text="Well done. Every lesson stays open, so you can come back to any of them." />;
    if (lessonToResume) {
      return (
        <Welcome title={lastOpened ? "Welcome back" : "Ready to start?"} text={lastOpened ? "Carry on where you stopped." : "Your first lesson is waiting. You can also choose any other from the list."}>
          <Button variant="primary" size="lg" icon={Play} onClick={() => handleSelectContent(lessonToResume)}>{lessonToResume.title}</Button>
        </Welcome>
      );
    }
    if (lessons.length === 0) {
      return (
        <Welcome title="No lessons yet" text={remaining ? `Your teacher has not added any lessons so far. ${remaining.text}` : "Your teacher has not added any lessons so far. They appear here as soon as there are some."}>
          {remaining && <Button variant="primary" size="lg" onClick={remaining.open}>{remaining.label}</Button>}
        </Welcome>
      );
    }
    if (remaining) return <Welcome title="All lessons are done" text={remaining.text}><Button variant="primary" size="lg" onClick={remaining.open}>{remaining.label}</Button></Welcome>;
    return <Welcome title="Choose a lesson" text="The lessons of this course are in the list." />;
  };

  if (loading) return <Spinner label="Opening the course" className="h-full" />;
  if (error) {
    return (
      <div className="max-w-md mx-auto px-6 py-24">
        <Notice>{error}</Notice>
        <Button className="mt-4" icon={ArrowLeft} onClick={onBack}>Back to the catalogue</Button>
      </div>
    );
  }

  const otherViews = {
    assignments: <CourseAssignments key={courseId} courseId={courseId} initialAssignmentId={initialAssignmentId} onChanged={refreshProgress} />,
    classes: <LiveClasses courseId={courseId} />,
    study: <CourseStudy key={`${courseId}-${cardsToOpen}`} courseId={courseId} initialCards={cardsToOpen} onOpenSource={openSource} />,
    quizzes: <CourseQuizList courseId={courseId} onQuizSubmitted={refreshProgress} />,
  };

  return (
    <div className="h-full flex flex-col">
      <div className="shrink-0 bg-surface border-b border-line px-4 sm:px-6 pt-3.5">
        <div className="flex items-center gap-x-4 gap-y-2">
          <div className="flex-1 min-w-0">
            <h1 className="text-lg leading-6 font-semibold truncate">{courseData?.title}</h1>
            {progress?.totalItems > 0 && (
              <div className="flex items-center gap-3 mt-1.5 text-[0.8125rem] text-slate-500">
                <Progress value={progress.progress} label="Course progress" className="w-20 sm:w-40" />
                <span className="tnum whitespace-nowrap">{progress.completedItems} of {progress.totalItems} done</span>
              </div>
            )}
          </div>
          <Button variant="ghost" icon={Star} onClick={() => setShowReviews(true)} className="hidden sm:inline-flex">Reviews</Button>
          <Button variant={showChat ? "secondary" : "primary"} icon={Sparkles} aria-pressed={showChat} onClick={() => setShowChat(!showChat)}>{showChat ? "Close tutor" : "Ask the tutor"}</Button>
        </div>
        <Tabs
          label="Parts of the course"
          tabs={VIEWS}
          value={courseView}
          onChange={(view) => {
            setCardsToOpen(null);
            if (view === "lessons") setCourseView("lessons");
            else openView(view);
          }}
          className="mt-1.5 border-b-0"
        />
      </div>

      <div className="flex-1 min-h-0 flex relative">
        {courseView !== "lessons" ? (
          <div className="flex-1 min-w-0 overflow-y-auto px-4 sm:px-8 py-7">{otherViews[courseView]}</div>
        ) : (
          <div className="flex-1 min-w-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
            <div className="lg:flex-1 min-w-0 lg:min-h-0 flex flex-col bg-surface">
              <div key={`lesson-${selectedContent?.id}`} className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto">{selectedContent ? lessonBody() : start()}</div>
              {selectedContent && (
                <LessonFooter
                  key={`footer-${selectedContent.id}`}
                  content={selectedContent}
                  done={isDone(selectedContent)}
                  next={nextLesson}
                  onComplete={() => report({ completed: true })}
                  onNext={handleSelectContent}
                  remaining={remaining}
                />
              )}
            </div>
            {/* Next to the tutor there is only room for it on a wide screen */}
            <div className={`lg:w-84 shrink-0 flex-col bg-surface border-t lg:border-t-0 lg:border-l border-line ${showChat ? "flex lg:hidden 2xl:flex" : "flex"}`}>
              {selectedContent && <Tabs label="About this lesson" tabs={sideTabs} value={openTab} onChange={setSideTab} className="px-4 gap-5! shrink-0" />}
              {/* Every tab starts at its top, but the lesson list keeps its place */}
              <div key={openTab === "lessons" ? openTab : `${selectedContent.id}-${openTab}`} className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
                {openTab === "questions" ? (
                  <LessonQuestions key={selectedContent.id} contentId={selectedContent.id} />
                ) : openTab === "transcript" ? (
                  <Transcript key={selectedContent.id} segments={transcript.segments} playbackRef={playbackRef} onSeek={seekHere} />
                ) : openTab === "summary" ? (
                  <LessonSummary material={material} onSeek={seekHere} onStudyCards={() => openCards(selectedContent.id)} />
                ) : (
                  <LessonList sections={courseData?.sections || []} selectedId={selectedContent?.id} onSelect={handleSelectContent} isDone={isDone} />
                )}
              </div>
            </div>
          </div>
        )}

        {showChat && (
          <div className="absolute inset-0 z-20 lg:static lg:w-104 shrink-0 bg-surface lg:border-l border-line animate-enter">
            <ChatInterface courseId={courseId} courseName={courseData?.title} isOpen={showChat} onClose={() => setShowChat(false)} onOpenSource={openSource} />
          </div>
        )}
      </div>

      {showReviews && (
        <Modal title={`Reviews of ${courseData?.title}`} onClose={() => setShowReviews(false)}>
          <CourseReviews courseId={courseId} canReview />
        </Modal>
      )}
    </div>
  );
};

export default CourseViewer;
