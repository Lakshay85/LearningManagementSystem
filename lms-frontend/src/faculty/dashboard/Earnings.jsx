import { useEffect, useState } from "react";
import { PageHeader, Tabs } from "../../components/ui";
import { Download, Loader2 } from "lucide-react";
import CouponManager from "../../components/finance/CouponManager";
import EarningsStatement from "../../components/finance/EarningsStatement";
import { Cell, Panel, Table } from "../../components/finance/Panels";
import facultyApi from "../../utils/facultyApi";
import financeApi from "../../utils/financeApi";
import { formatMoney } from "../../utils/formatMoney";
import { formatDateTime } from "../../utils/formatTime";

const TABS = [["earnings", "Earnings"], ["sales", "Sales"], ["coupons", "Coupons"]];

const Sales = () => {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");

  useEffect(() => {
    financeApi.sales(page).then(setData).catch((err) => setError(err?.message || "The sales could not be loaded."));
  }, [page]);

  const download = () => financeApi.exportSales().catch((err) => setError(err?.message || "The file could not be created."));

  return (
    <Panel
      title="Sales"
      action={<button onClick={download} className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:underline"><Download className="w-4 h-4" /> Download as a spreadsheet</button>}
    >
      {error && <p role="alert" className="text-sm text-red-700 mb-3">{error}</p>}
      {!data && !error && <Loader2 aria-label="Loading" className="w-8 h-8 text-brand-600 animate-spin mx-auto my-10" />}
      {data?.sales.length === 0 && <p className="text-sm text-slate-500">Nothing has been sold yet.</p>}
      {data?.sales.length > 0 && (
        <Table columns={[{ title: "Date" }, { title: "Course" }, { title: "Student" }, { title: "Paid", right: true }, { title: "Platform", right: true }, { title: "Your share", right: true }]}>
          {data.sales.map((sale) => (
            <tr key={sale.id} className="text-slate-800">
              <Cell>{formatDateTime(sale.paidAt)}</Cell>
              <Cell>{sale.courseTitle}{sale.couponCode && <span className="block text-[0.8125rem] text-slate-500">{sale.couponCode}, {formatMoney(sale.discountPaise)} off</span>}</Cell>
              <Cell>{sale.studentName}</Cell>
              <Cell right>{formatMoney(sale.amountPaise)}{sale.refundedPaise > 0 && <span className="block text-xs text-red-700">{formatMoney(sale.refundedPaise)} refunded</span>}</Cell>
              <Cell right>{formatMoney(sale.commissionPaise)}<span className="block text-[0.8125rem] text-slate-500">{sale.commissionPercent}%</span></Cell>
              <Cell right>{formatMoney(sale.sharePaise)}</Cell>
            </tr>
          ))}
        </Table>
      )}
      {(page > 1 || data?.hasMore) && (
        <div className="flex items-center justify-center gap-4 mt-5 text-sm text-slate-600">
          <button onClick={() => setPage(page - 1)} disabled={page === 1} className="font-semibold hover:underline disabled:opacity-40">Newer</button>
          Page {page}
          <button onClick={() => setPage(page + 1)} disabled={!data?.hasMore} className="font-semibold hover:underline disabled:opacity-40">Older</button>
        </div>
      )}
    </Panel>
  );
};

/** What the teacher earns, sale by sale, and the discount codes of their courses */
const Earnings = () => {
  const [tab, setTab] = useState("earnings");
  const [data, setData] = useState(null);
  const [courses, setCourses] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    financeApi.earnings().then(setData).catch((err) => setError(err?.message || "Your earnings could not be loaded."));
    facultyApi.getMyCourses().then((list) => setCourses(list.filter((course) => !course.isFree && Number(course.price) > 0))).catch(() => {});
  }, []);

  return (
    <div>
      <PageHeader title="Earnings" description="What your paid courses bring in, and when it is paid out." />
      <Tabs label="Earnings" tabs={TABS.map(([id, label]) => ({ id, label }))} value={tab} onChange={setTab} className="mb-6" />
      {tab === "earnings" && error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {tab === "earnings" && !data && !error && <Loader2 aria-label="Loading" className="w-8 h-8 text-brand-600 animate-spin mx-auto my-16" />}
      {tab === "earnings" && data && <EarningsStatement data={data} isOwn />}
      {tab === "sales" && <Sales />}
      {tab === "coupons" && <CouponManager courses={courses} />}
    </div>
  );
};

export default Earnings;
