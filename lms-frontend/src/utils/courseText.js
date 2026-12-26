/** The subjects and levels the server knows */
export const CATEGORIES = ["academics", "business", "data_science", "design", "language", "machine_learning", "marketing", "mobile_development", "music", "photography", "programming", "web_development", "other"];
export const LEVELS = ["beginner", "intermediate", "advanced", "all_levels"];

const sentence = (value) => {
  const text = String(value || "").replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export const formatCategory = (category) => sentence(category || "other");
export const formatLevel = (level) => (!level || level === "all_levels" ? "All levels" : sentence(level));

/** 95 minutes as "1 h 35 min" */
export const formatHours = (minutes) => {
  const hours = Math.floor((minutes || 0) / 60);
  const rest = Math.round((minutes || 0) % 60);
  return [hours && `${hours} h`, (rest || !hours) && `${rest} min`].filter(Boolean).join(" ");
};

/** What a course costs, in paise: { isFree, now, before } */
export const priceOf = (course) => {
  const full = Math.round(Number(course.price || 0) * 100);
  const reduced = course.discountPrice == null ? full : Math.round(Number(course.discountPrice) * 100);
  const now = Math.min(full, reduced);
  return { isFree: Boolean(course.isFree) || now <= 0, now, before: now < full ? full : null };
};
