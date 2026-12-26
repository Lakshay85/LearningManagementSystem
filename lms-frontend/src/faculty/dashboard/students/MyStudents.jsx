import { useEffect, useState } from "react";
import { Search, Users } from "lucide-react";
import { Avatar, EmptyState, Notice, PageHeader, Progress, Spinner } from "../../../components/ui";
import { DataTable, Pager, Td } from "../../../components/ui/DataTable";
import facultyApi from "../../../utils/facultyApi";

const PAGE_SIZE = 20;

const MyStudents = () => {
  const [students, setStudents] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    facultyApi.getFacultyStudents().then((list) => setStudents(list || [])).catch((err) => setError(err?.message || "Your students could not be loaded."));
  }, []);

  const words = search.toLowerCase().trim();
  const found = (students || []).filter((item) => `${item.firstName} ${item.lastName} ${item.email} ${item.course.title}`.toLowerCase().includes(words));
  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));

  return (
    <>
      <PageHeader title="Students" description="Everyone in your courses, one line for each course they joined." />
      {error && <Notice>{error}</Notice>}
      {!students && !error && <Spinner label="Loading your students" />}
      {students && (
        <div className="card overflow-hidden">
          <div className="p-3.5 border-b border-line">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                aria-label="Search students"
                placeholder="Search by name, email or course"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                className="input pl-9"
              />
            </div>
          </div>
          {found.length === 0 ? (
            <EmptyState icon={Users} title={students.length ? "No student matches" : "No students yet"} description={students.length ? "Try another name or course." : "They appear here as soon as someone joins a course of yours."} />
          ) : (
            <>
              <DataTable label="Students" columns={[{ title: "Student" }, { title: "Course", hide: "md" }, { title: "Progress" }, { title: "Joined", right: true, hide: "md" }]}>
                {found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((item) => (
                  <tr key={`${item.id}-${item.course.id}`} className="hover:bg-slate-50 transition-colors">
                    <Td>
                      <div className="flex items-center gap-3">
                        <Avatar user={item} size={34} />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900">{item.firstName} {item.lastName}</p>
                          <p className="text-[0.8125rem] text-slate-500 break-all">{item.email}</p>
                          <p className="md:hidden text-[0.8125rem] text-slate-500">{item.course.title}</p>
                        </div>
                      </div>
                    </Td>
                    <Td hide="md" className="text-slate-700">{item.course.title}</Td>
                    <Td>
                      <div className="flex items-center gap-3 min-w-28">
                        <Progress value={item.progress} label={`Progress of ${item.firstName} ${item.lastName}`} className="flex-1 max-w-32" />
                        <span className="w-9 text-right text-slate-600 tnum">{Math.round(item.progress || 0)}%</span>
                      </div>
                    </Td>
                    <Td right hide="md" className="text-slate-600">{new Date(item.enrolledAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</Td>
                  </tr>
                ))}
              </DataTable>
              <Pager page={page} pages={pages} total={found.length} noun={found.length === 1 ? "enrolment" : "enrolments"} onPage={setPage} />
            </>
          )}
        </div>
      )}
    </>
  );
};

export default MyStudents;
