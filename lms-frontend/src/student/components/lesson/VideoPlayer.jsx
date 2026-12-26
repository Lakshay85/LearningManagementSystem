import { useEffect, useMemo, useRef, useState } from "react";
import { Captions, Loader2, Maximize, Pause, Play, RotateCcw, RotateCw, VideoOff, Volume2, VolumeX } from "lucide-react";
import { getApiBaseUrl } from "../../../utils/apiClient";
import authApi from "../../../utils/authApi";
import { formatTimestamp } from "../../../utils/formatTime";

const Control = ({ label, icon: Icon, active = false, onClick }) => (
  <button type="button" onClick={onClick} aria-label={label} title={label} aria-pressed={active || undefined} className={`grid place-items-center w-9 h-9 rounded-lg transition-colors ${active ? "bg-white text-black" : "text-white hover:bg-white/15"}`}>
    {Icon && <Icon className="w-4.5 h-4.5" aria-hidden="true" />}
  </button>
);

const Problem = ({ title, text, onRetry }) => (
  <div role="alert" className="absolute inset-0 z-10 grid place-content-center justify-items-center gap-1 px-6 bg-black text-center text-white">
    <VideoOff className="w-7 h-7 mb-2 text-white/60" aria-hidden="true" />
    <p className="font-semibold">{title}</p>
    <p className="text-sm text-white/70">{text}</p>
    {onRetry && <button onClick={onRetry} className="btn btn-primary mt-4">Try again</button>}
  </div>
);

/** The transcript as captions that the browser can show over the video */
const captionsUrl = (segments) => {
  const time = (seconds) => new Date(seconds * 1000).toISOString().slice(11, 23);
  const cues = segments.map(({ start, end, text }) => `${time(start)} --> ${time(end)}\n${text.replaceAll("-->", "->")}`);
  return URL.createObjectURL(new Blob([`WEBVTT\n\n${cues.join("\n\n")}\n`], { type: "text/vtt" }));
};

const VideoPlayer = ({ video, startAt, seek, segments, playbackRef, onPause }) => {
  const videoRef = useRef(null);
  const frameRef = useRef(null);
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
    setError("Check your connection and try again.");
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
    // The whole frame, so that the controls come along
    if (document.fullscreenElement) document.exitFullscreen();
    else frameRef.current?.requestFullscreen();
  };

  if (!video?.id) return <div className="relative aspect-video bg-black"><Problem title="This video is not available" text="Choose another lesson for now." /></div>;

  return (
    <div ref={frameRef} className="group relative flex items-center justify-center bg-black w-full aspect-video max-h-[calc(100dvh-15rem)] [&:fullscreen]:max-h-none">
      {error && <Problem title="The video could not be played" text={error} onRetry={reload} />}
      {loading && !error && <Loader2 aria-label="Loading the video" className="absolute w-9 h-9 animate-spin text-white/80" />}
      <video
        ref={videoRef}
        src={`${getApiBaseUrl()}/videos/stream/${video.id}`}
        preload="metadata"
        playsInline
        className="w-full h-full object-contain"
        onClick={togglePlay}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onPlay={() => handlePlayingChange(true)}
        onPause={() => handlePlayingChange(false)}
        onError={handleVideoError}
        onLoadStart={() => setLoading(true)}
      >
        {captions && <track kind="captions" label="Captions" src={captions} />}
      </video>
      {!isPlaying && !loading && !error && (
        <button onClick={togglePlay} aria-label="Play" className="absolute grid place-items-center w-16 h-16 rounded-full bg-white text-[#131b2b] shadow-xl"><Play className="w-6 h-6 ml-1 fill-current" aria-hidden="true" /></button>
      )}
      <div className={`absolute inset-x-0 bottom-0 px-3 sm:px-4 pb-2 pt-8 bg-linear-to-t from-black/80 to-transparent transition-opacity ${isPlaying ? "opacity-0 group-hover:opacity-100 focus-within:opacity-100" : ""}`}>
        <input type="range" min="0" max="100" step="0.1" aria-label="Position in the video" aria-valuetext={formatTimestamp(currentTime)} value={duration ? (currentTime / duration) * 100 : 0} onChange={handleSeek} className="player-range w-full" style={{ "--filled": `${duration ? (currentTime / duration) * 100 : 0}%` }} />
        <div className="flex items-center gap-0.5 mt-1 text-white">
          <Control label={isPlaying ? "Pause" : "Play"} icon={isPlaying ? Pause : Play} onClick={togglePlay} />
          <Control label="Back 10 seconds" icon={RotateCcw} onClick={() => skip(-10)} />
          <Control label="Forward 10 seconds" icon={RotateCw} onClick={() => skip(10)} />
          <Control label={isMuted ? "Sound on" : "Sound off"} icon={isMuted ? VolumeX : Volume2} onClick={toggleMute} />
          <input
            type="range"
            min="0"
            max="100"
            aria-label="Volume"
            value={isMuted ? 0 : volume * 100}
            onChange={(event) => {
              const level = event.target.value / 100;
              setVolume(level);
              if (videoRef.current) {
                videoRef.current.volume = level;
                videoRef.current.muted = level === 0;
              }
              setIsMuted(level === 0);
            }}
            className="player-range hidden sm:block w-20"
            style={{ "--filled": `${isMuted ? 0 : volume * 100}%` }}
          />
          <span className="ml-3 text-[0.8125rem] tnum">{formatTimestamp(currentTime)} / {formatTimestamp(duration)}</span>
          <span className="flex-1" />
          {captions && <Control label="Captions" icon={Captions} active={showCaptions} onClick={() => setShowCaptions(!showCaptions)} />}
          <Control label="Full screen" icon={Maximize} onClick={toggleFullscreen} />
        </div>
      </div>
    </div>
  );
};

export default VideoPlayer;
