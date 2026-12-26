import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Download, Loader2 } from "lucide-react";
import ConfirmationModal from "../../components/common/ConfirmationModal";
import Modal from "../../components/common/Modal";
import CouponManager from "../../components/finance/CouponManager";
import EarningsStatement from "../../components/finance/EarningsStatement";
import MonthChart from "../../components/finance/MonthChart";
import { Cell, Figure, Panel, Table } from "../../components/finance/Panels";
import adminApi from "../../utils/adminApi";
import financeApi from "../../utils/financeApi";
import { formatMoney, toPaise } from "../../utils/formatMoney";

const input = "w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500";
const label = "block text-sm font-semibold text-slate-800 mb-1";
const primary = "px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60";

const PayoutForm = ({ teacher, available, onSaved, onClose }) => {
  const [amount, setAmount] = useState(String(available / 100));
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    const amountPaise = toPaise(amount);
    if (!amountPaise) {
      setError("Enter the amount you sent.");
      return;
    }
    try {
      setSaving(true);
      setError("");
      await financeApi.recordPayout({ teacherId: teacher.id, amountPaise, reference: reference || null, note: note || null });
      onSaved();
    } catch (err) {
      setError(err?.message || "The payout could not be recorded.");
      setSaving(false);
    }
  };

  return (
    <Modal title={`Record a payout to ${teacher.name}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-5">
        <p className="p-4 rounded-2xl bg-amber-50 text-sm text-amber-900">
          This moves no money. Send it first, for example by bank transfer or UPI, and then write it down here. The teacher gets a message.
        </p>
        <div>
          <label htmlFor="payout-amount" className={label}>Amount in rupees</label>
          <input id="payout-amount" inputMode="decimal" required value={amount} onChange={(event) => setAmount(event.target.value)} className={input} />
          <p className="text-xs text-slate-500 mt-1">{formatMoney(available)} can be paid out.</p>
        </div>
        <div>
          <label htmlFor="payout-reference" className={label}>Reference of the transfer (optional)</label>
          <input id="payout-reference" maxLength={100} value={reference} onChange={(event) => setReference(event.target.value)} className={input} />
        </div>
        <div>
          <label htmlFor="payout-note" className={label}>Note (optional, the teacher can read it)</label>
          <input id="payout-note" maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} className={input} />
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-5 py-2.5 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200">Close</button>
          <button type="submit" disabled={saving} className={primary}>{saving ? "Saving..." : "Record the payout"}</button>
        </div>
      </form>
    </Modal>
  );
};

const TeacherFinance = ({ teacher, onBack }) => {
  const [data, setData] = useState(null);
  const [paying, setPaying] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(
    () => financeApi.earningsOf(teacher.id).then(setData).catch((err) => setError(err?.message || "The earnings could not be loaded.")),
    [teacher.id]
  );
  useEffect(() => {
    load();
  }, [load]);

  const removePayout = async () => {
    try {
      await financeApi.removePayout(removing.id);
    } catch (err) {
      setError(err?.message || "The payout could not be removed.");
    }
    setRemoving(null);
    load();
  };

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"><ArrowLeft className="w-4 h-4" /> All teachers</button>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{teacher.name}</h2>
          <p className="text-sm text-slate-500">{teacher.email}</p>
        </div>
        <button onClick={() => setPaying(true)} disabled={!data || data.totals.available <= 0} className={primary}>Record a payout</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!data && !error && <Loader2 aria-label="Loading" className="w-8 h-8 text-indigo-600 animate-spin mx-auto my-16" />}
      {data && (
        <EarningsStatement
          data={data}
          onRemovePayout={setRemoving}
          action={
            <button onClick={() => financeApi.exportSalesOf(teacher.id, teacher.name).catch((err) => setError(err?.message || "The file could not be created."))} className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-700 hover:underline">
              <Download className="w-4 h-4" /> Sales as a spreadsheet
            </button>
          }
        />
      )}
      {paying && (
        <PayoutForm teacher={teacher} available={data.totals.available} onClose={() => setPaying(false)} onSaved={() => {
          setPaying(false);
          load();
        }} />
      )}
      <ConfirmationModal
        isOpen={Boolean(removing)} onClose={() => setRemoving(null)} onConfirm={removePayout} isDanger confirmText="Remove"
        title="Remove this payout?" message={`${formatMoney(removing?.amountPaise || 0)} counts as not paid out again. Do this only if it was recorded by mistake.`}
      />
    </div>
  );
};

/** Sales of the whole platform, what teachers are owed, and coupons */
const Finance = () => {
  const [tab, setTab] = useState("sales");
  const [data, setData] = useState(null);
  const [courses, setCourses] = useState([]);
  const [teacher, setTeacher] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(
    () => financeApi.overview().then(setData).catch((err) => setError(err?.message || "The sales could not be loaded.")),
    []
  );
  useEffect(() => {
    load();
    adminApi.getCourses({ limit: 100 }).then((result) => setCourses((result.items || []).filter((course) => !course.isFree))).catch(() => {});
  }, [load]);

  if (teacher) {
    return (
      <div className="max-w-6xl mx-auto">
        <TeacherFinance teacher={teacher} onBack={() => {
          setTeacher(null);
          load();
        }} />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="inline-flex p-1 rounded-xl bg-slate-200/70">
        {[["sales", "Sales and payouts"], ["coupons", "Coupons"]].map(([id, text]) => (
          <button key={id} onClick={() => setTab(id)} aria-pressed={tab === id} className={`px-4 py-1.5 rounded-lg text-sm font-semibold ${tab === id ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600"}`}>{text}</button>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {tab === "coupons" && <CouponManager courses={courses} allowAll />}
      {tab === "sales" && !data && !error && <Loader2 aria-label="Loading" className="w-8 h-8 text-indigo-600 animate-spin mx-auto my-16" />}
      {tab === "sales" && data && (
        <>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            <Figure label="Sales, without refunds" value={formatMoney(data.totals.salesPaise)} hint={`${data.totals.sales} ${data.totals.sales === 1 ? "sale" : "sales"}`} />
            <Figure label="Platform's share" value={formatMoney(data.totals.commissionPaise)} hint={`${data.commissionPercent}% of new sales, before payment fees`} />
            <Figure label="Teachers' share" value={formatMoney(data.totals.sharePaise)} />
            <Figure label="To pay out now" value={formatMoney(data.totals.availablePaise)} hint={`Sales older than ${data.holdDays} days`} />
          </div>
          <Panel title="Sales per month"><MonthChart months={data.months} field="salesPaise" label="Sales per month" /></Panel>
          <Panel title="Teachers">
            {data.teachers.length === 0 ? (
              <p className="text-sm text-slate-500">Nothing has been sold yet.</p>
            ) : (
              <Table columns={[{ title: "Teacher" }, { title: "Sales", right: true }, { title: "Share", right: true }, { title: "Paid out", right: true }, { title: "Not ready yet", right: true }, { title: "To pay out", right: true }, { title: "" }]}>
                {data.teachers.map((item) => (
                  <tr key={item.id} className="text-slate-800">
                    <Cell><span className="font-semibold">{item.name}</span><span className="block text-xs text-slate-500">{item.email}</span></Cell>
                    <Cell right>{formatMoney(item.salesPaise)}</Cell>
                    <Cell right>{formatMoney(item.sharePaise)}</Cell>
                    <Cell right>{formatMoney(item.paidOutPaise)}</Cell>
                    <Cell right>{formatMoney(item.pendingPaise)}</Cell>
                    <Cell right><span className={item.availablePaise < 0 ? "text-rose-700" : "font-semibold"}>{formatMoney(item.availablePaise)}</span></Cell>
                    <Cell right><button onClick={() => setTeacher(item)} aria-label={`Open the earnings of ${item.name}`} className="font-semibold text-indigo-700 hover:underline">Open</button></Cell>
                  </tr>
                ))}
              </Table>
            )}
          </Panel>
        </>
      )}
    </div>
  );
};

export default Finance;
