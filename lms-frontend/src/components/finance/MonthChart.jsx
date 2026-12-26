import { formatMoney } from "../../utils/formatMoney";
import Bars from "../ui/Bars";

const nameOf = (month, options) => new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, options);

/** Amounts per month. `months` is [{ month: "2026-12", sales }], oldest first; `field` names the amount to show */
const MonthChart = ({ months, field, label }) => (
  <Bars
    label={label}
    axis={64}
    least={5000}
    format={formatMoney}
    items={months.map((item) => ({
      key: item.month,
      label: nameOf(item.month, { month: "short" }),
      name: nameOf(item.month, { month: "long", year: "numeric" }),
      value: item[field],
      detail: `${item.sales} ${item.sales === 1 ? "sale" : "sales"}`,
    }))}
  />
);

export default MonthChart;
