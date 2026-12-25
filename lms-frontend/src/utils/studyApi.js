import apiClient from "./apiClient";

/** Transcripts, summaries, flashcards and practice questions */
const studyApi = {
  // Everyone in the course. Both are null while there is nothing to show
  transcript: (contentId) => apiClient(`/courses/content/${contentId}/transcript`),
  material: (contentId) => apiClient(`/courses/content/${contentId}/study-material`),

  // Student
  cardLessons: (courseId) => apiClient(`/courses/${courseId}/flashcards`),
  cardsToStudy: (courseId, contentId) =>
    apiClient(`/courses/${courseId}/flashcards/session`, { params: { contentId: contentId || undefined } }),
  reviewCard: (cardId, knew) => apiClient(`/flashcards/${cardId}/review`, { method: "PUT", data: { knew } }),
  practice: (courseId) => apiClient(`/courses/${courseId}/practice`),
  /** @param {"missed"|"course"} focus */
  createPractice: (courseId, focus) =>
    apiClient(`/courses/${courseId}/practice`, { method: "POST", data: { focus }, timeout: 120000 }),
  answerPractice: (setId, answers) => apiClient(`/practice/${setId}/answers`, { method: "PUT", data: { answers } }),

  // Teacher. Reading and making run in the background; aiLessons tells how far they are
  aiLessons: (courseId) => apiClient(`/courses/${courseId}/ai-lessons`),
  read: (contentId, again = false) => apiClient(`/courses/content/${contentId}/read`, { method: "POST", data: { again } }),
  makeMaterial: (contentId) => apiClient(`/courses/content/${contentId}/study-material`, { method: "POST" }),
  saveMaterial: (contentId, data) => apiClient(`/courses/content/${contentId}/study-material`, { method: "PUT", data }),
  publishMaterial: (contentId, published) =>
    apiClient(`/courses/content/${contentId}/study-material/published`, { method: "PUT", data: { published } }),
};

export default studyApi;
