import { ArrowRight, Eye } from "lucide-react";
import { describeAttempts, describeTimeLimit, quizAction, quizBadge } from "./quizStatus";

/** A quiz in a list, with the student's standing and the next step */
const QuizCard = ({ quiz, onOpen }) => {
  const badge = quizBadge(quiz);
  const action = quizAction(quiz);

  return (
    <div className="p-6 rounded-3xl bg-white border border-gray-100 shadow-sm hover:shadow-md hover:border-gray-200 transition-all flex flex-col justify-between gap-4">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className={`text-xs font-semibold px-3 py-1 rounded-full border ${badge.style}`}>{badge.label}</span>
          <span className="text-xs text-gray-500">
            {quiz.totalQuestions} {quiz.totalQuestions === 1 ? "question" : "questions"}
          </span>
        </div>
        <h3 className="text-base font-bold text-gray-900 line-clamp-1">{quiz.title}</h3>
        {quiz.description && <p className="text-sm text-gray-500 mt-1 line-clamp-2">{quiz.description}</p>}
        <p className="text-xs text-gray-500 mt-3">
          {describeTimeLimit(quiz.timeLimitMinutes)} • {describeAttempts(quiz)} • Pass at {quiz.passingScore}%
        </p>
      </div>
      <button
        onClick={() => onOpen(quiz.id)}
        className={`self-end inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-sm font-semibold transition ${
          action.primary
            ? "bg-indigo-600 hover:bg-indigo-700 text-white"
            : "bg-gray-100 hover:bg-gray-200 text-gray-800"
        }`}
      >
        {action.primary ? null : <Eye className="w-4 h-4" />}
        {action.label}
        {action.primary && <ArrowRight className="w-4 h-4" />}
      </button>
    </div>
  );
};

export default QuizCard;
