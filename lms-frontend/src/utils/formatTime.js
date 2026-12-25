/** Learning time for people: "45 min", "1 h 20 min" */
export const formatLearningTime = (seconds) => {
  if (!seconds) return "0 min";
  if (seconds < 60) return "< 1 min";
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${minutes} min`;
  return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
};

/** "Fri, 26 Dec, 17:00" in the reader's own time and format */
export const formatDateTime = (iso) =>
  new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Between the server's UTC dates and <input type="datetime-local">, which has no time zone */
export const toDateTimeInput = (iso) => {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
export const fromDateTimeInput = (value) => (value ? new Date(value).toISOString() : null);

export const formatFileSize = (bytes) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
