/** Shared by the money pages of teachers and administrators */
export const Panel = ({ title, action, children }) => (
  <section className="bg-white rounded-3xl shadow-sm p-6">
    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
      <h2 className="text-base font-bold text-slate-900">{title}</h2>
      {action}
    </div>
    {children}
  </section>
);

export const Figure = ({ label, value, hint }) => (
  <div className="bg-white rounded-3xl shadow-sm p-5">
    <p className="text-2xl font-bold text-slate-900">{value}</p>
    <p className="text-sm font-medium text-slate-700 mt-0.5">{label}</p>
    {hint && <p className="text-xs text-slate-500 mt-1">{hint}</p>}
  </div>
);

/** @param {Array} columns - [{ title, right }] */
export const Table = ({ columns, children }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm">
      <thead>
        <tr className="text-xs text-slate-500">
          {columns.map((column) => <th key={column.title} scope="col" className={`font-semibold pb-2 pr-4 last:pr-0 ${column.right ? "text-right" : "text-left"}`}>{column.title}</th>)}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);

export const Cell = ({ right, children }) => <td className={`py-2.5 pr-4 last:pr-0 align-top ${right ? "text-right tabular-nums whitespace-nowrap" : ""}`}>{children}</td>;
