/** One place for how a quiz's standing is described, shared by both quiz lists and the quiz page. */

export const describeTimeLimit = (minutes) => (minutes ? `${minutes} min` : "No time limit");

export const describeAttempts = (quiz) => {
  if (quiz.maxAttempts === null) return "Unlimited attempts";
  if (quiz.attemptsUsed === 0) return quiz.maxAttempts === 1 ? "1 attempt" : `${quiz.maxAttempts} attempts`;
  return `${quiz.attemptsLeft} of ${quiz.maxAttempts} attempts left`;
};

/** Badge text and colours */
export const quizBadge = (quiz) => {
  if (quiz.inProgress) return { label: "In progress", style: "bg-amber-50 text-amber-800 border-amber-200" };
  if (quiz.passed) return { label: `Passed: ${quiz.bestScore}%`, style: "bg-emerald-50 text-emerald-800 border-emerald-200" };
  if (quiz.hasSubmitted) return { label: `Not passed: ${quiz.bestScore}%`, style: "bg-rose-50 text-rose-800 border-rose-200" };
  return { label: "Not attempted", style: "bg-indigo-50 text-indigo-700 border-indigo-200" };
};

/** What the button does next */
export const quizAction = (quiz) => {
  if (quiz.inProgress) return { label: "Continue", primary: true };
  if (quiz.canStart) return { label: quiz.hasSubmitted ? "Try again" : "Take quiz", primary: true };
  return { label: "View result", primary: false };
};

export const formatCountdown = (seconds) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
};
