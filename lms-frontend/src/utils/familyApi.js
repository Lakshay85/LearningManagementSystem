import apiClient from "./apiClient";

/** Links between parents and students */
const familyApi = {
  // Student
  parents: () => apiClient("/family/parents"),
  createCode: () => apiClient("/family/invite", { method: "POST" }),

  // Parent
  signup: (data) => apiClient("/auth/parent/signup", { method: "POST", data }),
  children: () => apiClient("/family/children"),
  child: (studentId) => apiClient(`/family/children/${studentId}`),
  link: (code) => apiClient("/family/children", { method: "POST", data: { code } }),

  /** Either side ends the link, with the id of the other one */
  unlink: (userId) => apiClient(`/family/links/${userId}`, { method: "DELETE" }),
};

export default familyApi;
