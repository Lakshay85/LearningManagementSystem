/** 49900 paise as "₹499", 49950 as "₹499.50" */
export const formatMoney = (paise) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(paise / 100);

/** What someone typed as rupees, in paise. Null when it is not an amount */
export const toPaise = (rupees) => {
  const value = Number(String(rupees).replaceAll(",", "").trim());
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) : null;
};
