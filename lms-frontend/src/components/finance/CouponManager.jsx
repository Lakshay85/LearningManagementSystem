import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import ConfirmationModal from "../common/ConfirmationModal";
import Modal from "../common/Modal";
import financeApi from "../../utils/financeApi";
import { formatMoney, toPaise } from "../../utils/formatMoney";
import { formatDateTime, fromDateTimeInput } from "../../utils/formatTime";
import { Cell, Panel, Table } from "./Panels";

const input = "w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500";
const label = "block text-sm font-semibold text-slate-800 mb-1";
const link = "text-sm font-semibold hover:underline";

const CouponForm = ({ courses, allowAll, onSaved, onClose }) => {
  const [form, setForm] = useState({ code: "", courseId: allowAll ? "" : courses[0]?.id || "", kind: "percent", value: "", maxUses: "", expiresAt: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (name) => (event) => setForm({ ...form, [name]: event.target.value });

  const handleSubmit = async (event) => {
    event.preventDefault();
    const amount = form.kind === "percent" ? Number(form.value) : toPaise(form.value);
    if (!amount) {
      setError("Enter the discount.");
      return;
    }
    try {
      setSaving(true);
      setError("");
      await financeApi.createCoupon({
        code: form.code.trim() || null,
        courseId: form.courseId || null,
        ...(form.kind === "percent" ? { percentOff: amount } : { amountOffPaise: amount }),
        maxUses: form.maxUses ? Number(form.maxUses) : null,
        expiresAt: fromDateTimeInput(form.expiresAt),
      });
      onSaved();
    } catch (err) {
      setError(err?.message || "The coupon could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="New coupon" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="coupon-course" className={label}>Valid for</label>
          <select id="coupon-course" value={form.courseId} onChange={set("courseId")} className={input}>
            {allowAll && <option value="">All courses</option>}
            {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
          </select>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="coupon-kind" className={label}>Discount</label>
            <select id="coupon-kind" value={form.kind} onChange={set("kind")} className={input}>
              <option value="percent">Percentage</option>
              <option value="amount">Amount in rupees</option>
            </select>
          </div>
          <div>
            <label htmlFor="coupon-value" className={label}>{form.kind === "percent" ? "Percent off" : "Rupees off"}</label>
            <input id="coupon-value" type="number" required min={1} max={form.kind === "percent" ? 100 : 1000000} step={form.kind === "percent" ? 1 : "any"} value={form.value} onChange={set("value")} className={input} />
          </div>
        </div>
        <div>
          <label htmlFor="coupon-code" className={label}>Code (optional)</label>
          <input id="coupon-code" maxLength={30} placeholder="Leave empty for a random code" value={form.code} onChange={set("code")} className={`${input} uppercase placeholder:normal-case`} />
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="coupon-uses" className={label}>How often in total (optional)</label>
            <input id="coupon-uses" type="number" min={1} placeholder="No limit" value={form.maxUses} onChange={set("maxUses")} className={input} />
          </div>
          <div>
            <label htmlFor="coupon-end" className={label}>Valid until (optional)</label>
            <input id="coupon-end" type="datetime-local" value={form.expiresAt} onChange={set("expiresAt")} className={input} />
          </div>
        </div>
        <p className="text-xs text-slate-500">Every student can use a code once. With 100% off they get the course without paying.</p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-5 py-2.5 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200">Close</button>
          <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60">{saving ? "Saving..." : "Create coupon"}</button>
        </div>
      </form>
    </Modal>
  );
};

/**
 * Coupons with their use.
 * @param {Array} courses - paid courses to choose from
 * @param {boolean} [allowAll] - administrators can make coupons for all courses
 */
const CouponManager = ({ courses, allowAll = false }) => {
  const [coupons, setCoupons] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(
    () => financeApi.coupons().then(setCoupons).catch((err) => setError(err?.message || "The coupons could not be loaded.")),
    []
  );
  useEffect(() => {
    load();
  }, [load]);

  const run = async (request) => {
    try {
      setError("");
      await request();
    } catch (err) {
      setError(err?.message || "That did not work. Please try again.");
    }
    load();
  };
  const canCreate = allowAll || courses.length > 0;

  return (
    <Panel
      title="Coupons"
      action={
        <button onClick={() => setShowForm(true)} disabled={!canCreate} title={canCreate ? undefined : "Coupons need a course with a price"} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50">
          <Plus className="w-4 h-4" /> New coupon
        </button>
      }
    >
      {error && <p role="alert" className="text-sm text-red-700 mb-3">{error}</p>}
      {!coupons && !error && <Loader2 aria-label="Loading" className="w-8 h-8 text-indigo-600 animate-spin mx-auto my-10" />}
      {coupons?.length === 0 && <p className="text-sm text-slate-500">{canCreate ? "No coupons yet." : "Coupons are for courses with a price. You have none yet."}</p>}
      {coupons?.length > 0 && (
        <Table columns={[{ title: "Code" }, { title: "Discount" }, { title: "Course" }, { title: "Used", right: true }, { title: "Sales", right: true }, { title: "" }]}>
          {coupons.map((coupon) => {
            const isOff = !coupon.isActive || coupon.isExpired;
            return (
              <tr key={coupon.id} className={isOff ? "text-slate-500" : "text-slate-800"}>
                <Cell>
                  <span className="font-bold tracking-wide">{coupon.code}</span>
                  <span className="block text-xs text-slate-500">
                    {!coupon.isActive ? "Switched off" : coupon.isExpired ? "Expired" : coupon.expiresAt ? `Until ${formatDateTime(coupon.expiresAt)}` : "No end date"}
                  </span>
                </Cell>
                <Cell>{coupon.percentOff ? `${coupon.percentOff}%` : formatMoney(coupon.amountOffPaise)}</Cell>
                <Cell>{coupon.courseTitle || "All courses"}</Cell>
                <Cell right>{coupon.uses}{coupon.maxUses ? ` of ${coupon.maxUses}` : ""}</Cell>
                <Cell right>{formatMoney(coupon.revenuePaise)}</Cell>
                <Cell right>
                  <button onClick={() => run(() => financeApi.changeCoupon(coupon.id, { isActive: !coupon.isActive }))} className={`${link} text-indigo-700 mr-4`}>{coupon.isActive ? "Switch off" : "Switch on"}</button>
                  <button onClick={() => setDeleting(coupon)} className={`${link} text-red-700`}>Delete</button>
                </Cell>
              </tr>
            );
          })}
        </Table>
      )}
      {showForm && (
        <CouponForm courses={courses} allowAll={allowAll} onClose={() => setShowForm(false)} onSaved={() => {
          setShowForm(false);
          load();
        }} />
      )}
      <ConfirmationModal
        isOpen={Boolean(deleting)} onClose={() => setDeleting(null)} isDanger confirmText="Delete"
        onConfirm={() => {
          run(() => financeApi.removeCoupon(deleting.id));
          setDeleting(null);
        }}
        title={`Delete ${deleting?.code}?`} message="Nobody can use the code any more. Sales made with it stay as they are."
      />
    </Panel>
  );
};

export default CouponManager;
