import apiClient, { uploadWithProgress } from "./apiClient";
import saveBlob from "./saveBlob";

const toFormData = (fields, files) => {
  const form = new FormData();
  Object.entries(fields).forEach(([name, value]) => [value].flat().forEach((item) => form.append(name, item)));
  files.forEach((file) => form.append("files", file));
  return form;
};

const assignmentApi = {
  /** Teachers get drafts and counts, students the published ones with their own standing */
  listForCourse: (courseId) => apiClient(`/assignments/course/${courseId}`),

  // Student
  get: (id) => apiClient(`/assignments/${id}`),
  /** @param {object} work - { text, keep: ids of files to keep, files: new File objects } */
  handIn: (id, { text, keep, files }) =>
    apiClient(`/assignments/${id}/submission`, {
      method: "PUT",
      data: toFormData({ text, keep }, files),
      headers: { "Content-Type": "multipart/form-data" },
    }),

  // Teacher
  create: (data) => apiClient("/assignments", { method: "POST", data }),
  update: (id, data) => apiClient(`/assignments/${id}`, { method: "PATCH", data }),
  publish: (id) => apiClient(`/assignments/${id}/publish`, { method: "POST" }),
  remove: (id) => apiClient(`/assignments/${id}`, { method: "DELETE" }),
  attach: (id, files) => uploadWithProgress(`/assignments/${id}/files`, toFormData({}, files)),
  detach: (fileId) => apiClient(`/assignments/files/${fileId}`, { method: "DELETE" }),
  submissions: (id) => apiClient(`/assignments/${id}/submissions`),
  grade: (submissionId, points, feedback) =>
    apiClient(`/assignments/submissions/${submissionId}/grade`, { method: "PUT", data: { points, feedback } }),
  returnForChanges: (submissionId, feedback) =>
    apiClient(`/assignments/submissions/${submissionId}/return`, { method: "PUT", data: { feedback } }),

  /** Loaded with the session instead of linked to, so an expired sign-in is renewed first */
  download: async (file) => {
    saveBlob(await apiClient(`/assignments/files/${file.id}`, { responseType: "blob" }), file.name);
  },
};

export default assignmentApi;
