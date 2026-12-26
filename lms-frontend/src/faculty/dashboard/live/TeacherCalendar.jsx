import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import Calendar from "../../../components/calendar/Calendar";
import facultyApi from "../../../utils/facultyApi";
import ClassDetails from "./ClassDetails";
import ClassForm from "./ClassForm";

/** Live classes and due dates in all of the teacher's courses */
const TeacherCalendar = () => {
  const [courses, setCourses] = useState([]);
  const [version, setVersion] = useState(0);
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(null); // { item } while the form is open, without item for a new class

  useEffect(() => {
    facultyApi.getMyCourses().then(setCourses).catch(() => {});
  }, []);

  const refresh = () => {
    setOpen(null);
    setForm(null);
    setVersion(version + 1);
  };

  return (
    <div className="max-w-7xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900">Calendar</h1>
      <p className="text-sm text-gray-500 mt-1 mb-6">Your live classes, and when assignments are due. Students get a reminder 30 minutes before a class.</p>
      <Calendar
        version={version}
        onManage={setOpen}
        action={
          <button
            onClick={() => setForm({})}
            disabled={courses.length === 0}
            title={courses.length === 0 ? "Create a course first" : undefined}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" /> Plan a live class
          </button>
        }
      />
      {open && !form && <ClassDetails item={open} onEdit={() => setForm({ item: open })} onChanged={refresh} onClose={() => setOpen(null)} />}
      {form && <ClassForm courses={courses} item={form.item} onSaved={refresh} onClose={() => setForm(null)} />}
    </div>
  );
};

export default TeacherCalendar;
