import { useEffect, useState } from "react";
import notificationApi from "../../utils/notificationApi";
import { Card, Notice, Spinner } from "../ui";

const GROUPS = [
  {
    title: "How",
    options: [
      { key: "inAppNotifications", label: "In the app", hint: "Shown under the bell" },
      { key: "emailNotifications", label: "By email", hint: "Needs a confirmed email address" },
    ],
  },
  {
    title: "What about",
    options: [
      { key: "enrollmentAlerts", label: "Enrollments", hint: "Your own, and new students in courses you teach" },
      { key: "newContentAlerts", label: "New lessons", hint: "Lessons added to your courses, and finished uploads" },
      { key: "assignmentAlerts", label: "Assignments", hint: "New ones, grades, and work handed in to you" },
      { key: "reminderNotifications", label: "Live classes and reminders", hint: "New, moved or cancelled classes, and what is due soon" },
      { key: "discussionAlerts", label: "Questions", hint: "Questions to you, and answers to yours" },
      { key: "courseUpdates", label: "Course updates", hint: "When a course is published" },
    ],
  },
];

/** Every switch saves right away */
const NotificationPreferences = () => {
  const [preferences, setPreferences] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    notificationApi
      .getPreferences()
      .then(setPreferences)
      .catch((err) => setError(err?.message || "Your preferences could not be loaded."));
  }, []);

  const toggle = async (key) => {
    const before = preferences;
    setPreferences({ ...before, [key]: !before[key] });
    setError("");
    try {
      setPreferences(await notificationApi.updatePreferences({ [key]: !before[key] }));
    } catch (err) {
      setPreferences(before);
      setError(err?.message || "The change could not be saved.");
    }
  };

  return (
    <Card title="Notifications" description="Changes are saved at once. Messages about your password and account are always sent.">
      {error && <Notice className="mb-4">{error}</Notice>}
      {!preferences && !error && <Spinner />}
      {preferences &&
        GROUPS.map((group) => (
          <fieldset key={group.title} className="mt-5 first:mt-0">
            <legend className="text-sm font-semibold text-slate-900 mb-1">{group.title}</legend>
            {group.options.map((option) => (
              <label key={option.key} className="flex items-center justify-between gap-6 py-3 border-t border-slate-100 cursor-pointer">
                <span>
                  <span className="block text-sm font-medium text-slate-800">{option.label}</span>
                  <span className="block text-[0.8125rem] text-slate-500">{option.hint}</span>
                </span>
                <span className="relative inline-flex shrink-0">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={preferences[option.key]}
                    onChange={() => toggle(option.key)}
                    className="peer sr-only"
                  />
                  <span className="h-6 w-11 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-500" />
                  <span className="absolute left-1 top-1 h-4 w-4 rounded-full bg-white transition-transform peer-checked:translate-x-5" />
                </span>
              </label>
            ))}
          </fieldset>
        ))}
    </Card>
  );
};

export default NotificationPreferences;
