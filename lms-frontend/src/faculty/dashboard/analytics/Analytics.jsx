import { useEffect, useState } from "react";
import CourseRating from "../../../components/common/CourseRating";
import { Card, EmptyState, Notice, PageHeader, Spinner, StatStrip } from "../../../components/ui";
import Bars from "../../../components/ui/Bars";
import { DataTable, Td } from "../../../components/ui/DataTable";
import facultyApi from "../../../utils/facultyApi";
import { formatLearningTime } from "../../../utils/formatTime";

const MONTHS = 6;

/** How many of the items were created in each of the last months, oldest first */
const perMonth = (items) => {
  const today = new Date();
  return Array.from({ length: MONTHS }, (_, index) => {
    const month = new Date(today.getFullYear(), today.getMonth() - (MONTHS - 1 - index), 1);
    const value = items.filter(({ createdAt }) => {
      const date = new Date(createdAt);
      return date.getFullYear() === month.getFullYear() && date.getMonth() === month.getMonth();
    }).length;
    return { key: month.toISOString(), label: month.toLocaleDateString(undefined, { month: "short" }), name: month.toLocaleDateString(undefined, { month: "long", year: "numeric" }), value };
  });
};

const Analytics = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([facultyApi.getMyCourses(), facultyApi.getMyVideoStats(), facultyApi.getEngagement(), facultyApi.getVideoAnalyticsDetails(), facultyApi.getAllContent({ fileType: "video", sortBy: "popular", limit: 6 })])
      .then(([courses, stats, engagement, videos, popular]) =>
        setData({ courses, stats: stats.data, engagement, videos: [...videos.data.publishedVideos, ...videos.data.draftVideos], popular: popular.data })
      )
      .catch((err) => setError(err?.message || "The numbers could not be loaded."));
  }, []);

  if (error) return <Notice>{error}</Notice>;
  if (!data) return <Spinner label="Loading the numbers" />;
  const enrolments = data.courses.reduce((sum, course) => sum + (course.enrollmentCount || 0), 0);
  const byStudents = [...data.courses].sort((a, b) => (b.enrollmentCount || 0) - (a.enrollmentCount || 0)).slice(0, 8);

  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" description="How your courses and videos are used." />
      <StatStrip
        items={[
          { label: "Enrolments", value: enrolments.toLocaleString(), detail: `In ${data.courses.length} ${data.courses.length === 1 ? "course" : "courses"}` },
          { label: "Active students", value: data.engagement.activeStudents, detail: "Last 30 days" },
          { label: "Learning time", value: formatLearningTime(data.engagement.learningSeconds), detail: "Last 30 days" },
          { label: "Video views", value: (data.stats?.totalViews || 0).toLocaleString(), detail: `${data.stats?.totalVideos || 0} videos` },
        ]}
      />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <Card title="Courses by students" flush>
          {byStudents.length === 0 ? (
            <EmptyState title="No courses yet" />
          ) : (
            <DataTable label="Courses by students" columns={[{ title: "Course" }, { title: "Rating", hide: "sm" }, { title: "Students", right: true }]}>
              {byStudents.map((course) => <tr key={course.id}><Td className="font-medium text-slate-900">{course.title}</Td><Td hide="sm"><CourseRating course={course} /></Td><Td right>{course.enrollmentCount || 0}</Td></tr>)}
            </DataTable>
          )}
        </Card>
        <Card title="Most watched videos" flush>
          {data.popular.length === 0 ? (
            <EmptyState title="No videos yet" />
          ) : (
            <DataTable label="Most watched videos" columns={[{ title: "Video" }, { title: "Views", right: true }]}>
              {data.popular.map((video) => <tr key={video.id}><Td className="font-medium text-slate-900">{video.title}</Td><Td right>{(video.viewCount || 0).toLocaleString()}</Td></tr>)}
            </DataTable>
          )}
        </Card>
      </div>
      <Card title="Videos uploaded" description={`Per month, last ${MONTHS} months`}><Bars label="Videos uploaded per month" items={perMonth(data.videos)} axis={28} /></Card>
    </div>
  );
};

export default Analytics;
