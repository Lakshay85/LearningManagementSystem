import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import Modal from "../../components/common/Modal";
import DocumentViewer from "./DocumentViewer";
import studentApi from "../../utils/studentApi";
import { getApiBaseUrl } from "../../utils/apiClient";

/** A free lesson, shown before enrolling */
const LessonPreview = ({ lesson, onClose }) => {
  const [content, setContent] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    studentApi
      .getLessonPreview(lesson.id)
      .then(setContent)
      .catch((err) => setError(err?.message || "The preview could not be loaded."));
  }, [lesson.id]);

  let body = <Loader2 aria-label="Loading preview" className="w-8 h-8 text-indigo-600 animate-spin mx-auto my-12" />;
  if (error) {
    body = <p role="alert" className="text-sm text-red-700">{error}</p>;
  } else if (content?.videoId) {
    body = (
      <video
        controls
        src={`${getApiBaseUrl()}/videos/stream/${content.videoId}`}
        onError={() => setError("This video could not be played.")}
        className="w-full max-h-[65vh] rounded-xl bg-black"
      />
    );
  } else if (content?.document) {
    body = (
      <div className="h-[65vh]">
        <DocumentViewer document={content.document} content={content} />
      </div>
    );
  } else if (content) {
    body = <p className="text-gray-800 whitespace-pre-wrap">{content.textContent || "This lesson is empty."}</p>;
  }

  return (
    <Modal title={`Free preview: ${lesson.title}`} onClose={onClose} wide>
      {body}
    </Modal>
  );
};

export default LessonPreview;
