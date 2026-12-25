import apiClient from "./apiClient";

/** Questions under lessons. Writing returns the whole question with all its replies. */
const discussionApi = {
  list: (contentId, page = 1) => apiClient(`/courses/content/${contentId}/posts`, { params: { page } }),
  write: (contentId, body, parentId = null) =>
    apiClient(`/courses/content/${contentId}/posts`, { method: "POST", data: { body, parentId } }),
  edit: (postId, body) => apiClient(`/posts/${postId}`, { method: "PATCH", data: { body } }),
  remove: (postId) => apiClient(`/posts/${postId}`, { method: "DELETE" }),

  /** Teacher: questions in all their courses */
  inbox: ({ unanswered, page = 1 }) => apiClient("/faculty/questions", { params: { unanswered, page } }),
};

export default discussionApi;
