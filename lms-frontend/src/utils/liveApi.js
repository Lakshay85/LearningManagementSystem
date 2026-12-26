import apiClient, { getApiBaseUrl } from "./apiClient";

/** Live classes and the calendar */
const liveApi = {
  events: (start, end) => apiClient("/calendar", { params: { start: start.toISOString(), end: end.toISOString() } }),
  /** The address a calendar app can subscribe to. With renew, the old one stops working */
  feedUrl: async (renew = false) => {
    const { path } = await apiClient("/calendar/feed", { method: "POST", data: { renew } });
    return `${getApiBaseUrl()}${path}`;
  },

  forCourse: (courseId) => apiClient(`/courses/${courseId}/live-classes`),
  /** Counts as attending. The meeting opens whether or not this works */
  join: (classId) => apiClient(`/live-classes/${classId}/join`, { method: "POST" }).catch(() => {}),

  // Teacher
  create: (courseId, data) => apiClient(`/courses/${courseId}/live-classes`, { method: "POST", data }),
  update: (classId, data) => apiClient(`/live-classes/${classId}`, { method: "PATCH", data }),
  cancel: (classId, following) => apiClient(`/live-classes/${classId}/cancel`, { method: "POST", data: { following } }),
  attendance: (classId) => apiClient(`/live-classes/${classId}/attendance`),
};

export default liveApi;
