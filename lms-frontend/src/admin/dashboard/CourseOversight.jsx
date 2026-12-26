import { useState } from "react";
import ConfirmationModal from "../../components/common/ConfirmationModal";
import CourseCover from "../../components/common/CourseCover";
import CustomSelect from "../../components/common/CustomSelect";
import { Badge, Button, PageHeader } from "../../components/ui";
import { Td } from "../../components/ui/DataTable";
import { toast } from "../../components/ui/toast";
import adminApi from "../../utils/adminApi";
import { formatCategory } from "../../utils/courseText";
import AdminList from "../AdminList";
import useAdminList from "../useAdminList";

const STATUS = { published: ["Published", "good"], pending_review: ["In review", "warning"], draft: ["Draft", "neutral"], archived: ["Archived", "neutral"] };

const CourseOversight = () => {
  const list = useAdminList(adminApi.getCourses, { status: "" });
  const [asking, setAsking] = useState(null);

  const unpublish = async () => {
    const course = asking;
    setAsking(null);
    try {
      await adminApi.unpublishCourse(course.id);
      toast.success(`${course.title} is a draft again`);
    } catch (err) {
      toast.error(err?.message || "The course could not be unpublished.");
    }
    list.reload();
  };

  return (
    <>
      <PageHeader title="Courses" description="All courses of all teachers. You can take a published one back to draft." />
      <AdminList
        list={list}
        noun={["course", "courses"]}
        search="Search by course or teacher"
        filters={<CustomSelect aria-label="Status" value={list.query.status} onChange={list.setFilter("status")} options={[{ value: "", label: "Every status" }, ...Object.entries(STATUS).map(([value, [label]]) => ({ value, label }))]} className="w-44" />}
        columns={[{ title: "Course" }, { title: "Teacher", hide: "md" }, { title: "Status", hide: "sm" }, { title: "Students", right: true, hide: "md" }, { title: "Created", right: true, hide: "lg" }, { title: "" }]}
      >
        {(course) => {
          const [label, tone] = STATUS[course.status] || STATUS.draft;
          return (
            <tr key={course.id} className="hover:bg-slate-50 transition-colors">
              <Td><div className="flex items-center gap-4"><CourseCover course={course} className="w-18 h-11 rounded-md shrink-0" /><div className="min-w-0"><p className="font-medium text-slate-900">{course.title}</p><p className="text-[0.8125rem] text-slate-500">{formatCategory(course.category)}</p></div></div></Td>
              <Td hide="md"><p className="text-slate-800">{course.instructorName}</p><p className="text-[0.8125rem] text-slate-500">{course.instructorEmail}</p></Td>
              <Td hide="sm"><Badge tone={tone}>{label}</Badge></Td>
              <Td right hide="md">{course.enrollmentCount || 0}</Td>
              <Td right hide="lg">{new Date(course.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</Td>
              <Td right>{course.status === "published" && <Button size="sm" onClick={() => setAsking(course)}>Unpublish</Button>}</Td>
            </tr>
          );
        }}
      </AdminList>
      <ConfirmationModal isOpen={Boolean(asking)} onClose={() => setAsking(null)} onConfirm={unpublish} title={`Unpublish ${asking?.title}?`} message="New students can no longer find it. Those who joined keep it, and the teacher can publish it again." confirmText="Unpublish" isDanger />
    </>
  );
};

export default CourseOversight;
