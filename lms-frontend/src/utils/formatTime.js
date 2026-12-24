/** Learning time for people: "45 min", "1 h 20 min" */
export const formatLearningTime = (seconds) => {
  if (!seconds) return "0 min";
  if (seconds < 60) return "< 1 min";
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${minutes} min`;
  return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
};
