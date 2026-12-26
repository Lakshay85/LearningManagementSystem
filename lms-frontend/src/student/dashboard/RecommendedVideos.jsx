import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import CourseCover from "../../components/common/CourseCover";
import Modal from "../../components/common/Modal";
import apiClient, { getApiBaseUrl } from "../../utils/apiClient";
import { formatTimestamp } from "../../utils/formatTime";

/** Videos that teachers opened to everyone. The section is left out when there are none. */
const RecommendedVideos = () => {
  const [videos, setVideos] = useState([]);
  const [playing, setPlaying] = useState(null);

  useEffect(() => {
    apiClient("/videos/public", { method: "GET", params: { limit: 8 } })
      .then((result) => setVideos(result?.data || []))
      .catch(() => {}); // an extra: the page is complete without it
  }, []);

  if (videos.length === 0) return null;
  return (
    <section>
      <h2 className="text-base font-semibold mb-3">Open videos from teachers</h2>
      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {videos.map((video) => (
          <li key={video.id}>
            <button onClick={() => setPlaying(video)} className="group w-full text-left">
              <span className="relative block rounded-xl overflow-hidden border border-line">
                <CourseCover course={{ id: video.id, title: video.title, thumbnailUrl: video.thumbnailUrl }} className="block w-full aspect-video" />
                <span className="absolute inset-0 grid place-items-center bg-slate-950/0 group-hover:bg-slate-950/30 transition-colors"><span className="grid place-items-center w-10 h-10 rounded-full bg-white text-[#131b2b] shadow-md"><Play className="w-4 h-4 ml-0.5 fill-current" aria-hidden="true" /></span></span>
                {video.duration > 0 && <span className="absolute bottom-2 right-2 px-1.5 h-5 leading-5 rounded bg-black/75 text-white text-xs tnum">{formatTimestamp(video.duration)}</span>}
              </span>
              <span className="block mt-2.5 text-sm font-medium text-slate-900 line-clamp-2">{video.title}</span>
              {video.uploader && <span className="block text-[0.8125rem] text-slate-500">{video.uploader.firstName} {video.uploader.lastName}</span>}
            </button>
          </li>
        ))}
      </ul>
      {playing && (
        <Modal title={playing.title} onClose={() => setPlaying(null)} wide>
          <video src={`${getApiBaseUrl()}/videos/stream/${playing.id}`} controls autoPlay className="w-full max-h-[70vh] rounded-lg bg-black" />
        </Modal>
      )}
    </section>
  );
};

export default RecommendedVideos;
