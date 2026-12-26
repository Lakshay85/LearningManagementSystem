import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Captions,
  GraduationCap,
  Star,
  Video,
  FileText,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Play,
  Pause,
  CheckCircle,
  Clock,
  File,
  Loader2,
  Volume2,
  VolumeX,
  Maximize,
  SkipBack,
  SkipForward,
  MessageSquare,
  NotebookPen,
  Radio,
  ClipboardCheck,
} from "lucide-react";
import authApi from "../../utils/authApi";
import studentApi from "../../utils/studentApi";
import ChatInterface from "../components/ChatInterface";
import Quiz from "./Quiz";
import CourseQuizList from "./CourseQuizList";
import { getApiBaseUrl } from "../../utils/apiClient";
import useLessonReporter from "../hooks/useLessonReporter";
import DocumentViewer from "../components/DocumentViewer";
import CourseAssignments from "../components/assignments/CourseAssignments";
import CourseReviews from "../components/reviews/CourseReviews";
import LessonQuestions from "../../components/discussion/LessonQuestions";
import Modal from "../../components/common/Modal";
import LiveClasses from "../components/LiveClasses";
import CourseStudy from "../components/study/CourseStudy";
import LessonSummary from "../components/study/LessonSummary";
import Transcript from "../components/study/Transcript";
import studyApi from "../../utils/studyApi";
import { formatTimestamp } from "../../utils/formatTime";

const ContentTypeIcon = ({ type, className = "w-5 h-5" }) => {
  switch (type) {
    case "video":
      return <Video className={`${className} text-blue-500`} />;
    case "document":
      return <FileText className={`${className} text-green-500`} />;
    case "text":
      return <BookOpen className={`${className} text-purple-500`} />;
    case "quiz":
      return <ClipboardCheck className={`${className} text-amber-500`} />;
    default:
      return <File className={`${className} text-gray-500`} />;
  }
};

/** The transcript as captions that the browser can show over the video */
const captionsUrl = (segments) => {
  const time = (seconds) => new Date(seconds * 1000).toISOString().slice(11, 23);
  const cues = segments.map(({ start, end, text }) => `${time(start)} --> ${time(end)}\n${text.replaceAll("-->", "->")}`);
  return URL.createObjectURL(new Blob([`WEBVTT\n\n${cues.join("\n\n")}\n`], { type: "text/vtt" }));
};

const VideoPlayer = ({ video, content, startAt, seek, segments, playbackRef, onPause }) => {
  const videoRef = useRef(null);
  const retriedRef = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showCaptions, setShowCaptions] = useState(false);
  const captions = useMemo(() => (segments ? captionsUrl(segments) : null), [segments]);

  useEffect(() => () => captions && URL.revokeObjectURL(captions), [captions]);

  useEffect(() => {
    const track = videoRef.current?.textTracks[0];
    if (track) track.mode = showCaptions ? "showing" : "hidden";
  }, [showCaptions, captions]);

  // A link into this video was clicked. Before the video has loaded, handleLoadedMetadata takes care of it
  useEffect(() => {
    const player = videoRef.current;
    if (seek && player?.readyState > 0) {
      player.currentTime = seek.seconds;
      player.play().catch(() => {});
    }
  }, [seek]);

  // Handle missing video data
  if (!video || !video.id) {
    return (
      <div className="h-full flex flex-col bg-black">
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center max-w-md">
            <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
              <Video className="w-8 h-8 text-red-500" />
            </div>
            <h4 className="text-white font-semibold mb-2">
              Video Not Available
            </h4>
            <p className="text-gray-300 text-sm">
              This video could not be loaded. Please try selecting another
              lesson.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const togglePlay = () => {
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
      } else {
        videoRef.current.play();
      }
    }
  };

  const toggleMute = () => {
    if (videoRef.current) {
      videoRef.current.muted = !isMuted;
      setIsMuted(!isMuted);
    }
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
      playbackRef.current.position = videoRef.current.currentTime;
    }
  };

  const handleLoadedMetadata = () => {
    const player = videoRef.current;
    if (!player) return;
    // Pick up after a reload, or from the last visit unless the video was almost finished
    const from = playbackRef.current.position ?? startAt ?? 0;
    if (playbackRef.current.position === null && seek) {
      player.currentTime = seek.seconds;
      player.play().catch(() => {}); // not allowed without a click; then the student presses play
    } else if (from > 0 && from < player.duration * 0.9) {
      player.currentTime = from;
    }
    playbackRef.current.duration = player.duration;
    setDuration(player.duration);
    setLoading(false);
    setError(null);
  };

  const handlePlayingChange = (playing) => {
    setIsPlaying(playing);
    playbackRef.current.playing = playing;
    if (!playing) onPause();
  };

  const reload = async () => {
    setError(null);
    setLoading(true);
    // Any API call renews an expired session, which the video address needs too
    await authApi.getCurrentUser().catch(() => {});
    videoRef.current?.load();
  };

  const handleVideoError = () => {
    if (!retriedRef.current) {
      retriedRef.current = true;
      reload();
      return;
    }
    setLoading(false);
    setError("Failed to load video. Please check your connection or try again later.");
  };

  const handleSeek = (e) => {
    const seekTime = (e.target.value / 100) * duration;
    if (videoRef.current) {
      videoRef.current.currentTime = seekTime;
      setCurrentTime(seekTime);
    }
  };

  const skip = (seconds) => {
    if (videoRef.current) {
      videoRef.current.currentTime += seconds;
    }
  };

  const toggleFullscreen = () => {
    if (videoRef.current) {
      if (document.fullscreenElement) {
        document.exitFullscreen();
      } else {
        videoRef.current.requestFullscreen();
      }
    }
  };

  return (
    <div className="h-full flex flex-col bg-black">
      {/* Video Container */}
      <div className="flex-1 relative flex items-center justify-center">
        {error ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black">
            <div className="text-center max-w-md">
              <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
                <Video className="w-8 h-8 text-red-500" />
              </div>
              <h4 className="text-white font-semibold mb-2">
                Unable to Play Video
              </h4>
              <p className="text-gray-300 text-sm mb-4">{error}</p>
              <button
                onClick={reload}
                className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors text-sm"
              >
                Retry
              </button>
            </div>
          </div>
        ) : loading ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black">
            <div className="text-center">
              <Loader2 className="w-12 h-12 animate-spin text-white mx-auto mb-4" />
              <p className="text-gray-300 text-sm">Loading video...</p>
            </div>
          </div>
        ) : null}
        <video
          ref={videoRef}
          src={`${getApiBaseUrl()}/videos/stream/${video.id}`}
          preload="metadata"
          className="max-w-full max-h-full"
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onPlay={() => handlePlayingChange(true)}
          onPause={() => handlePlayingChange(false)}
          onError={handleVideoError}
          onLoadStart={() => setLoading(true)}
        >
          {captions && <track kind="captions" label="Captions" src={captions} />}
        </video>
      </div>

      {/* Video Controls */}
      <div className="bg-gray-900 p-4 space-y-3">
        {/* Progress Bar */}
        <div className="flex items-center gap-3">
          <span className="text-white text-sm w-14">
            {formatTimestamp(currentTime)}
          </span>
          <input
            type="range"
            min="0"
            max="100"
            value={duration ? (currentTime / duration) * 100 : 0}
            onChange={handleSeek}
            className="flex-1 h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
          />
          <span className="text-white text-sm w-14">
            {formatTimestamp(duration)}
          </span>
        </div>

        {/* Control Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={() => skip(-10)}
              className="p-2 text-white hover:bg-white/10 rounded-lg transition-colors"
            >
              <SkipBack className="w-5 h-5" />
            </button>
            <button
              onClick={togglePlay}
              className="p-3 bg-indigo-600 text-white rounded-full hover:bg-indigo-700 transition-colors"
            >
              {isPlaying ? (
                <Pause className="w-6 h-6" />
              ) : (
                <Play className="w-6 h-6" />
              )}
            </button>
            <button
              onClick={() => skip(10)}
              className="p-2 text-white hover:bg-white/10 rounded-lg transition-colors"
            >
              <SkipForward className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center gap-3">
            {/* Volume */}
            <div className="flex items-center gap-2">
              <button
                onClick={toggleMute}
                className="p-2 text-white hover:bg-white/10 rounded-lg transition-colors"
              >
                {isMuted ? (
                  <VolumeX className="w-5 h-5" />
                ) : (
                  <Volume2 className="w-5 h-5" />
                )}
              </button>
              <input
                type="range"
                min="0"
                max="100"
                value={isMuted ? 0 : volume * 100}
                onChange={(e) => {
                  const newVolume = e.target.value / 100;
                  setVolume(newVolume);
                  if (videoRef.current) {
                    videoRef.current.volume = newVolume;
                  }
                  if (newVolume > 0) setIsMuted(false);
                }}
                className="w-20 h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
              />
            </div>

            {captions && (
              <button
                onClick={() => setShowCaptions(!showCaptions)}
                aria-pressed={showCaptions}
                aria-label="Captions"
                className={`p-2 rounded-lg transition-colors ${showCaptions ? "bg-white text-gray-900" : "text-white hover:bg-white/10"}`}
              >
                <Captions className="w-5 h-5" />
              </button>
            )}

            {/* Fullscreen */}
            <button
              onClick={toggleFullscreen}
              className="p-2 text-white hover:bg-white/10 rounded-lg transition-colors"
            >
              <Maximize className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Video Info */}
        <div className="text-white">
          <h3 className="font-semibold">{content.title}</h3>
          {content.description && (
            <p className="text-sm text-gray-400 mt-1">{content.description}</p>
          )}
        </div>
      </div>
    </div>
  );
};

const TextContent = ({ content }) => {
  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-3 p-4 border-b border-gray-200 bg-white">
        <BookOpen className="w-6 h-6 text-purple-500" />
        <h3 className="font-semibold text-gray-900">{content.title}</h3>
      </div>
      <div className="flex-1 p-6 overflow-auto bg-white">
        <div className="prose max-w-none whitespace-pre-wrap">
          {content.textContent || (
            <p className="text-gray-500">No text content available.</p>
          )}
        </div>
      </div>
    </div>
  );
};

const SidebarSection = ({ section, selectedContent, onSelectContent, isDone }) => {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <div className="border-b border-gray-200">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors"
      >
        <div className="flex items-center gap-3">
          <span className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-600 flex items-center justify-center font-semibold text-sm">
            {section.order}
          </span>
          <span className="font-medium text-gray-900 text-left">
            {section.title}
          </span>
        </div>
        {isOpen ? (
          <ChevronUp className="w-4 h-4 text-gray-400" />
        ) : (
          <ChevronDown className="w-4 h-4 text-gray-400" />
        )}
      </button>

      {isOpen && (
        <div className="pb-2">
          {section.contents.map((content) => (
            <button
              key={content.id}
              onClick={() => onSelectContent(content, section)}
              className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors ${selectedContent?.id === content.id
                ? "bg-indigo-50 border-l-4 border-indigo-600"
                : "hover:bg-gray-50 border-l-4 border-transparent"
                }`}
            >
              {isDone(content) ? (
                <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" aria-label="Completed" />
              ) : (
                <ContentTypeIcon type={content.contentType} className="w-4 h-4 flex-shrink-0" />
              )}
              <span
                className={`text-sm flex-1 ${selectedContent?.id === content.id
                  ? "text-indigo-600 font-medium"
                  : "text-gray-600"
                  }`}
              >
                {content.title}
              </span>
              {content.estimatedMinutes && (
                <span className="text-xs text-gray-400 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {content.estimatedMinutes}m
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const RemainingButton = ({ remaining }) => (
  <button
    onClick={remaining.open}
    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
  >
    <ClipboardCheck className="w-4 h-4" />
    {remaining.label}
  </button>
);

const CertificateLink = ({ code }) => (
  <a
    href={`/certificate/${code}`}
    target="_blank"
    rel="noreferrer"
    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 transition-colors"
  >
    <Award className="w-4 h-4" />
    View certificate
  </a>
);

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
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 border-t border-gray-200 bg-white flex-shrink-0">
      <div className="flex items-center gap-3 min-w-0 text-sm" aria-live="polite">
        {done ? (
          <span className="flex items-center gap-2 font-medium text-emerald-700">
            <CheckCircle className="w-5 h-5" /> Completed
          </span>
        ) : content.contentType === "quiz" ? (
          <span className="text-gray-500">Submit the quiz to complete this lesson</span>
        ) : (
          <button
            onClick={markComplete}
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2 rounded-lg font-medium whitespace-nowrap text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition-colors disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
            Mark as complete
          </button>
        )}
        {error && <span className="text-red-600">{error}</span>}
      </div>
      {next && (
        <button
          onClick={() => onNext(next)}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 transition-colors min-w-0"
        >
          <span className="truncate max-w-56">Next: {next.title}</span>
          <ArrowRight className="w-4 h-4 flex-shrink-0" />
        </button>
      )}
      {!next && remaining && <RemainingButton remaining={remaining} />}
    </div>
  );
};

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
        setError("Failed to load course content. Please try again.");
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
      ? { text: "All lessons are done. The quiz is still open.", label: "Take the course quiz", open: () => openView("quizzes") }
      : { text: "All lessons are done. There is work you have not handed in.", label: "Open assignments", open: () => openView("assignments") };

  const { transcript, material } = aids[selectedContent?.id] || {};
  const sideTabs = [
    ["lessons", "Lessons"],
    ["questions", "Questions"],
    ...(transcript ? [["transcript", "Transcript"]] : []),
    ...(material ? [["summary", "Summary"]] : []),
  ];
  // The next lesson may not have the tab that is open
  const openTab = selectedContent && sideTabs.some(([id]) => id === sideTab) ? sideTab : "lessons";
  const seekHere = (seconds) => setSeek({ contentId: selectedContent.id, seconds });

  const renderContentViewer = () => {
    if (!selectedContent) {
      return (
        <div className="h-full flex items-center justify-center bg-gray-100">
          <div className="text-center">
            <BookOpen className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            {progress?.status === "completed" ? (
              <div className="max-w-md">
                <p className="text-lg font-semibold text-gray-900 mb-2">You finished this course!</p>
                {progress.certificateCode ? (
                  <CertificateLink code={progress.certificateCode} />
                ) : (
                  <p className="text-sm text-gray-600">
                    To earn your certificate, pass {progress.quizzesToPass.join(", ")}.
                  </p>
                )}
                <p className="text-sm text-gray-500 mt-4">Open any lesson to review it.</p>
              </div>
            ) : lessonToResume ? (
              <>
                <p className="text-gray-500 mb-4">
                  {lastOpened ? "Pick up where you left off" : "Ready to start?"}
                </p>
                <button
                  onClick={() => handleSelectContent(lessonToResume)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg font-medium text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
                >
                  <Play className="w-4 h-4" />
                  {lessonToResume.title}
                </button>
              </>
            ) : remaining ? (
              <>
                <p className="text-gray-500 mb-4">{remaining.text}</p>
                <RemainingButton remaining={remaining} />
              </>
            ) : (
              <p className="text-gray-500">Select a lesson to start learning</p>
            )}
          </div>
        </div>
      );
    }

    switch (selectedContent.contentType) {
      case "video":
        return (
          <VideoPlayer
            key={selectedContent.id}
            video={selectedContent.video}
            content={selectedContent}
            startAt={progress?.lessons[selectedContent.id]?.positionSeconds}
            seek={seek?.contentId === selectedContent.id ? seek : null}
            segments={transcript?.segments}
            playbackRef={playbackRef}
            onPause={() => report().catch(() => {})}
          />
        );
      case "document":
        return (
          <DocumentViewer
            key={selectedContent.id}
            document={selectedContent.document}
            content={selectedContent}
          />
        );
      case "text":
        return <TextContent content={selectedContent} />;
      case "quiz":
        return (
          <div className="h-full overflow-y-auto p-4 bg-gray-50">
            <Quiz
              quizId={selectedContent.quizId}
              onComplete={refreshProgress}
            />
          </div>
        );
      default:
        return (
          <div className="h-full flex items-center justify-center bg-gray-100">
            <p className="text-gray-500">Unknown content type</p>
          </div>
        );
    }
  };

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-12 h-12 animate-spin text-indigo-500 mx-auto mb-4" />
          <p className="text-gray-500">Loading course content...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
            <FileText className="w-8 h-8 text-red-500" />
          </div>
          <p className="text-gray-900 font-medium mb-2">Error Loading Course</p>
          <p className="text-gray-500 mb-4">{error}</p>
          <button
            onClick={onBack}
            className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4 border-b border-gray-200 bg-white flex-shrink-0">
        <button
          onClick={onBack}
          className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-gray-600" />
        </button>
        <div className="flex-1 min-w-60">
          <h2 className="font-bold text-gray-900 truncate">
            {courseData?.title}
          </h2>
          {progress && progress.totalItems > 0 && (
            <div className="flex items-center gap-3 mt-1.5">
              <div
                role="progressbar"
                aria-label="Course progress"
                aria-valuenow={Math.round(progress.progress)}
                aria-valuemin={0}
                aria-valuemax={100}
                className="w-40 h-1.5 bg-gray-200 rounded-full overflow-hidden"
              >
                <div
                  className="h-full bg-emerald-600 rounded-full transition-all duration-500"
                  style={{ width: `${progress.progress}%` }}
                />
              </div>
              <span className="text-xs text-gray-500 whitespace-nowrap">
                {progress.completedItems} of {progress.totalItems} done
              </span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          {progress?.certificateCode && selectedContent && (
            <a
              href={`/certificate/${progress.certificateCode}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 transition-colors"
            >
              <Award className="w-4 h-4" /> Certificate
            </a>
          )}
          <button
            onClick={() => setShowReviews(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 transition-colors"
          >
            <Star className="w-4 h-4" /> Reviews
          </button>
          {[
            { view: "quizzes", label: "Quizzes", icon: ClipboardCheck },
            { view: "assignments", label: "Assignments", icon: NotebookPen },
            { view: "study", label: "Study", icon: GraduationCap },
            { view: "classes", label: "Live classes", icon: Radio },
          ].map((tab) => (
            <button
              key={tab.view}
              onClick={() => {
                setCardsToOpen(null);
                openView(courseView === tab.view ? "lessons" : tab.view);
              }}
              aria-pressed={courseView === tab.view}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                courseView === tab.view ? "bg-amber-600 text-white" : "text-amber-800 bg-amber-50 hover:bg-amber-100"
              }`}
            >
              <tab.icon className="w-4 h-4" /> {tab.label}
            </button>
          ))}
          <button
            onClick={() => setShowChat(!showChat)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all transform hover:scale-105 ${showChat
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-200'
              : 'text-indigo-600 bg-indigo-50 hover:bg-indigo-100'
              }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span className="font-medium">Ask AI</span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Content Viewer */}
        <div className="flex-1 min-w-0 overflow-hidden flex flex-col">
          {courseView === "assignments" ? (
            <div className="h-full overflow-y-auto p-6 bg-gray-50">
              <CourseAssignments key={courseId} courseId={courseId} initialAssignmentId={initialAssignmentId} onChanged={refreshProgress} />
            </div>
          ) : courseView === "classes" ? (
            <div className="h-full overflow-y-auto p-6 bg-gray-50">
              <LiveClasses courseId={courseId} />
            </div>
          ) : courseView === "study" ? (
            <div className="h-full overflow-y-auto p-6 bg-gray-50">
              <CourseStudy key={`${courseId}-${cardsToOpen}`} courseId={courseId} initialCards={cardsToOpen} onOpenSource={openSource} />
            </div>
          ) : courseView === "quizzes" ? (
            <div className="h-full overflow-y-auto p-4 bg-gray-50">
              <CourseQuizList
                courseId={courseId}
                courseTitle={courseData?.title}
                onQuizSubmitted={refreshProgress}
              />
            </div>
          ) : (
            <>
              <div className="flex-1 min-h-0">{renderContentViewer()}</div>
              {selectedContent && (
                <LessonFooter
                  key={selectedContent.id}
                  content={selectedContent}
                  done={isDone(selectedContent)}
                  next={nextLesson}
                  onComplete={() => report({ completed: true })}
                  onNext={handleSelectContent}
                  remaining={remaining}
                />
              )}
            </>
          )}
        </div>

        {/* Course Sidebar */}
        {/* Next to the chat there is only room for it on a wide screen */}
        <div className={`w-80 bg-white flex-shrink-0 flex-col ${showChat ? "hidden 2xl:flex" : "flex"}`}>
          {selectedContent && (
            <div role="tablist" className="flex border-b border-gray-200 flex-shrink-0">
              {sideTabs.map(([id, label]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={openTab === id}
                  onClick={() => setSideTab(id)}
                  className={`flex-1 py-3 font-semibold border-b-2 ${sideTabs.length > 3 ? "text-xs" : "text-sm"} ${
                    openTab === id ? "border-indigo-600 text-indigo-700" : "border-transparent text-gray-500 hover:text-gray-800"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {/* Every tab starts at its top, but the lesson list keeps its place */}
          <div key={openTab === "lessons" ? openTab : `${selectedContent.id}-${openTab}`} className="flex-1 overflow-y-auto">
          {openTab === "questions" ? (
            <LessonQuestions key={selectedContent.id} contentId={selectedContent.id} />
          ) : openTab === "transcript" ? (
            <Transcript key={selectedContent.id} segments={transcript.segments} playbackRef={playbackRef} onSeek={seekHere} />
          ) : openTab === "summary" ? (
            <LessonSummary material={material} onSeek={seekHere} onStudyCards={() => openCards(selectedContent.id)} />
          ) : (
          <>
          <div className="p-4 border-b border-gray-200">
            <h3 className="font-semibold text-gray-900">Course Content</h3>
            <p className="text-sm text-gray-500 mt-1">
              {courseData?.sections?.length || 0} {courseData?.sections?.length === 1 ? "section" : "sections"} •{" "}
              {lessons.length} {lessons.length === 1 ? "lesson" : "lessons"}
            </p>
          </div>
          <div>
            {courseData?.sections?.map((section) => (
              <SidebarSection
                key={section.id}
                section={section}
                selectedContent={selectedContent}
                onSelectContent={handleSelectContent}
                isDone={isDone}
              />
            ))}
          </div>
          </>
          )}
          </div>
        </div>

        {/* AI Chat Panel */}
        {showChat && (
          <div className="w-96 border-l border-gray-200 flex-shrink-0 animate-in slide-in-from-right duration-300">
            <ChatInterface
              courseId={courseId}
              courseName={courseData?.title}
              isOpen={showChat}
              onClose={() => setShowChat(false)}
              onOpenSource={openSource}
            />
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
