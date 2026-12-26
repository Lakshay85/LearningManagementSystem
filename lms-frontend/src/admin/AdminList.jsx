import { Search, SearchX } from "lucide-react";
import { EmptyState, Notice, Spinner } from "../components/ui";
import { DataTable, Pager } from "../components/ui/DataTable";

/** The frame around every list of the administrator: search, filters, table and pages */
const AdminList = ({ list, columns, noun, search, filters, children }) => (
  <div className="card overflow-hidden">
    {(search || filters) && (
      <div className="flex flex-wrap gap-2.5 p-3.5 border-b border-line">
        {search && (
          <div className="relative flex-1 min-w-56">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
            <input type="search" aria-label={search} placeholder={search} value={list.typed} onChange={(event) => list.setTyped(event.target.value)} className="input pl-9" />
          </div>
        )}
        {filters}
      </div>
    )}
    {list.error && <div className="p-5"><Notice action={<button onClick={list.reload} className="font-semibold underline">Try again</button>}>{list.error}</Notice></div>}
    {list.loading && <Spinner />}
    {!list.loading && !list.error && list.items.length === 0 && <EmptyState icon={SearchX} title="Nothing found" description="Try another word or filter." />}
    {list.items.length > 0 && (
      <>
        <DataTable label={noun[1]} columns={columns}>{list.items.map(children)}</DataTable>
        <Pager page={list.query.page} pages={list.pages} total={list.total} noun={noun[list.total === 1 ? 0 : 1]} onPage={list.setPage} />
      </>
    )}
  </div>
);

export default AdminList;
