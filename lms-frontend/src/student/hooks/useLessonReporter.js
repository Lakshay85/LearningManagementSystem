import { useCallback, useEffect, useRef } from "react";
import studentApi from "../../utils/studentApi";

const REPORT_EVERY_SECONDS = 15;

/**
 * Tells the server about the open lesson: when it opens, every 15 seconds of learning, and when it closes.
 * Videos count while playing, everything else while the page is visible. Quizzes report by being submitted.
 *
 * @param {object|null} lesson - The open course content
 * @param {Function} onProgress - Receives the course progress the server returns. Must be stable (useCallback)
 * @returns {{playbackRef: object, report: Function}} The video player keeps playbackRef up to date
 */
export default function useLessonReporter(lesson, onProgress) {
  const playbackRef = useRef({ playing: false, position: null, duration: null });
  const reportRef = useRef(() => Promise.resolve());
  const lessonId = lesson?.id;
  const type = lesson?.contentType;

  useEffect(() => {
    if (!lessonId || type === "quiz") return;

    const isVideo = type === "video";
    const playback = { playing: false, position: null, duration: null };
    playbackRef.current = playback;
    let seconds = 0;

    const report = async (extra = {}) => {
      const body = { learnedSeconds: seconds, ...extra };
      seconds = 0;
      if (isVideo && playback.position !== null && playback.duration) {
        body.positionSeconds = Math.floor(playback.position);
        body.durationSeconds = Math.max(1, Math.floor(playback.duration));
      }
      onProgress(await studentApi.reportLesson(lessonId, body));
    };
    // A missed report is not worth interrupting the lesson for; the next one catches up
    const reportQuietly = () => report().catch((err) => console.warn("Progress not saved:", err?.message));

    reportRef.current = report;
    reportQuietly();
    const timer = setInterval(() => {
      const learning = isVideo ? playback.playing : document.visibilityState === "visible";
      if (learning) seconds += 1;
      if (seconds >= REPORT_EVERY_SECONDS) reportQuietly();
    }, 1000);

    return () => {
      clearInterval(timer);
      if (seconds > 0) reportQuietly();
    };
  }, [lessonId, type, onProgress]);

  const report = useCallback((extra) => reportRef.current(extra), []);
  return { playbackRef, report };
}
