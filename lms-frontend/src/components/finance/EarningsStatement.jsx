import { formatMoney } from "../../utils/formatMoney";
import { formatDateTime } from "../../utils/formatTime";
import MonthChart from "./MonthChart";
import { StatStrip } from "../ui";
import { Cell, Panel, Table } from "./Panels";

/**
 * One teacher's earnings, as the teacher and an administrator see them
 * @param {boolean} [isOwn] - the teacher is looking
 */
const EarningsStatement = ({ data, isOwn = false, action, onRemovePayout }) => {
  const { totals } = data;
  const share = isOwn ? "Your share" : "Teacher's share";
  return (
    <div className="space-y-6">
      <StatStrip
        items={[
          { label: "Ready to be paid out", value: formatMoney(totals.available), detail: totals.available < 0 ? "A refund came after a payout. New sales settle it." : undefined },
          { label: "Not ready yet", value: formatMoney(totals.pending), detail: `Sales of the last ${data.holdDays} days, in case of refunds` },
          { label: "Paid out so far", value: formatMoney(totals.paidOut) },
          {
            label: `${share} in total`,
            value: formatMoney(totals.share),
            detail: `${formatMoney(totals.gross)} in sales${totals.refunded ? `, ${formatMoney(totals.refunded)} refunded` : ""}, ${formatMoney(totals.commission)} for the platform`,
          },
        ]}
      />
      <Panel title={`${share} per month`} action={action}>
        <MonthChart months={data.months} field="sharePaise" label={`${share} per month`} />
        <p className="text-xs text-slate-500 mt-4">The platform keeps {data.commissionPercent}% of new sales. Earlier sales keep the percentage of their day.</p>
      </Panel>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel title="Courses">
          {data.courses.length === 0 ? (
            <p className="text-sm text-slate-500">Nothing has been sold yet.</p>
          ) : (
            <Table columns={[{ title: "Course" }, { title: "Sales", right: true }, { title: "Share", right: true }]}>
              {data.courses.map((course) => (
                <tr key={`${course.title}-${course.sales}-${course.sharePaise}`} className="text-slate-800">
                  <Cell>{course.title}</Cell><Cell right>{course.sales}</Cell><Cell right>{formatMoney(course.sharePaise)}</Cell>
                </tr>
              ))}
            </Table>
          )}
        </Panel>
        <Panel title="Payouts">
          {data.payouts.length === 0 ? (
            <p className="text-sm text-slate-500">No payout yet.</p>
          ) : (
            <ul className="space-y-3">
              {data.payouts.map((payout) => (
                <li key={payout.id} className="flex items-start justify-between gap-4 text-sm">
                  <span className="text-slate-600">
                    {formatDateTime(payout.paidAt)}
                    {payout.reference && <span className="block text-xs">Reference {payout.reference}</span>}
                    {payout.note && <span className="block text-xs">{payout.note}</span>}
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block font-semibold text-slate-900 tabular-nums">{formatMoney(payout.amountPaise)}</span>
                    {onRemovePayout && <button onClick={() => onRemovePayout(payout)} className="text-[0.8125rem] font-medium text-red-700 hover:underline">Remove</button>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
};

export default EarningsStatement;
