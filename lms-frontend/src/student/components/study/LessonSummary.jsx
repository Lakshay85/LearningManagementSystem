import { Layers } from "lucide-react";
import { formatTimestamp } from "../../../utils/formatTime";

/** The published summary of the open lesson, with a way to its flashcards */
const LessonSummary = ({ material, onSeek, onStudyCards }) => (
  <div className="p-4 space-y-5">
    <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap">{material.summary}</p>
    {material.points.length > 0 && (
      <div>
        <h3 className="text-sm font-semibold text-gray-900 mb-2">Remember</h3>
        <ul className="space-y-2">
          {material.points.map((point) => (
            <li key={point.text} className="text-sm text-gray-700 pl-3 border-l-2 border-indigo-200">
              {point.text}
              {point.startSeconds !== null && (
                <button onClick={() => onSeek(point.startSeconds)} className="ml-1.5 text-xs font-semibold text-indigo-700 hover:underline">
                  {formatTimestamp(point.startSeconds)}
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    )}
    {material.cards.length > 0 && (
      <button
        onClick={onStudyCards}
        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700"
      >
        <Layers className="w-4 h-4" /> Study {material.cards.length} flashcards
      </button>
    )}
    <p className="text-xs text-gray-500">Written with AI and published by your teacher.</p>
  </div>
);

export default LessonSummary;
