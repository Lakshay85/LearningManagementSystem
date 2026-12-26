import { Card } from "../ui";

/** Shared by the money pages of teachers and administrators */
export const Panel = ({ title, action, children }) => <Card title={title} action={action}>{children}</Card>;

/** @param {Array} columns - [{ title, right }] */
export const Table = ({ columns, children }) => (
  <div className="overflow-x-auto -mx-5">
    <table className="w-full text-sm">
      <thead>
        <tr className="border-y border-line bg-sunken">
          {columns.map((column) => <th key={column.title} scope="col" className={`h-9 px-5 text-[0.8125rem] font-medium text-slate-500 whitespace-nowrap ${column.right ? "text-right" : "text-left"}`}>{column.title}</th>)}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">{children}</tbody>
    </table>
  </div>
);

export const Cell = ({ right, children }) => <td className={`px-5 py-3 align-top ${right ? "text-right tnum whitespace-nowrap" : ""}`}>{children}</td>;
