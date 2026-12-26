/** The recorded actions in words, and how they are marked */
export const ACTIONS = {
  "user.created": ["Created a user", "good"],
  "user.updated": ["Changed a user", "neutral"],
  "user.activated": ["Activated a user", "good"],
  "user.deactivated": ["Deactivated a user", "warning"],
  "user.deleted": ["Deleted a user", "bad"],
  "user.role_changed": ["Changed a role", "warning"],
  "llm.limit_changed": ["Changed an AI limit", "neutral"],
  "course.unpublished": ["Unpublished a course", "warning"],
  "content.removed": ["Removed a file", "bad"],
  "post.removed": ["Removed a question or reply", "bad"],
  "review.removed": ["Removed a review", "bad"],
  "quiz.removed": ["Archived a quiz", "warning"],
  "payout.recorded": ["Recorded a payout", "good"],
  "payout.removed": ["Removed a payout", "bad"],
  "system.setting_changed": ["Changed a setting", "neutral"],
  "admin.login": ["Signed in", "neutral"],
};

export const describeAction = (action) => ACTIONS[action] || [action.replaceAll(/[._]/g, " "), "neutral"];

export const FEATURES = { rag_chat: "AI tutor", quiz_generation: "Quiz drafts", study: "Study material" };
export const describeFeature = (feature) => FEATURES[feature] || feature.replaceAll("_", " ");

export const ROLES = { student: "Student", faculty: "Teacher", teacher: "Teacher", parent: "Parent", admin: "Administrator" };
