import apiClient from "./apiClient";

/** Course reviews. Every call returns the updated list: average, counts, the caller's own review and one page */
const reviewApi = {
  list: (courseId, page = 1) => apiClient(`/courses/${courseId}/reviews`, { method: "GET", params: { page } }),
  save: (courseId, review) => apiClient(`/courses/${courseId}/reviews/mine`, { method: "PUT", data: review }),
  remove: (courseId) => apiClient(`/courses/${courseId}/reviews/mine`, { method: "DELETE" }),
};

export default reviewApi;
