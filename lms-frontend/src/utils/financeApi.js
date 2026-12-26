import apiClient from "./apiClient";
import saveBlob from "./saveBlob";

/** Coupons, earnings and payouts. Every amount is in paise */
const financeApi = {
  coupons: () => apiClient("/coupons"),
  createCoupon: (data) => apiClient("/coupons", { method: "POST", data }),
  changeCoupon: (id, data) => apiClient(`/coupons/${id}`, { method: "PATCH", data }),
  removeCoupon: (id) => apiClient(`/coupons/${id}`, { method: "DELETE" }),

  // Teacher
  earnings: () => apiClient("/faculty/earnings"),
  sales: (page) => apiClient("/faculty/earnings/sales", { params: { page } }),
  exportSales: async () => saveBlob(await apiClient("/faculty/earnings/export", { responseType: "blob" }), "sales.csv"),

  // Administrator
  overview: () => apiClient("/admin/earnings"),
  earningsOf: (teacherId) => apiClient(`/admin/earnings/${teacherId}`),
  exportSalesOf: async (teacherId, name) =>
    saveBlob(await apiClient(`/admin/earnings/${teacherId}/export`, { responseType: "blob" }), `sales ${name}.csv`),
  /** Writes down a payout made outside of the app. It moves no money */
  recordPayout: (data) => apiClient("/admin/payouts", { method: "POST", data }),
  removePayout: (id) => apiClient(`/admin/payouts/${id}`, { method: "DELETE" }),
};

export default financeApi;
