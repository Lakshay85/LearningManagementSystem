import { useState } from "react";
import { Tag, X } from "lucide-react";
import paymentApi from "../../utils/paymentApi";
import { formatMoney } from "../../utils/formatMoney";

/**
 * Enter a discount code before paying.
 * @param {object|null} quote - the accepted code with its price
 */
const CouponField = ({ courseId, quote, onQuote }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");

  if (quote) {
    return (
      <p className="text-sm text-emerald-800 flex items-center gap-2">
        <Tag className="w-4 h-4" aria-hidden="true" />
        <span><span className="font-semibold">{quote.couponCode}</span> takes off {formatMoney(quote.discountPaise)}</span>
        <button onClick={() => onQuote(null)} aria-label="Remove the code" className="p-1 rounded text-gray-500 hover:bg-gray-200"><X className="w-4 h-4" /></button>
      </p>
    );
  }
  if (!isOpen) return <button onClick={() => setIsOpen(true)} className="text-sm font-semibold text-indigo-700 hover:underline">I have a discount code</button>;

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      setChecking(true);
      setError("");
      onQuote(await paymentApi.quote(courseId, code));
    } catch (err) {
      setError(err?.message || "The code could not be checked.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="flex gap-2">
        <input autoFocus required aria-label="Discount code" placeholder="Discount code" maxLength={60} value={code} onChange={(event) => setCode(event.target.value)} className="w-44 px-3 py-2 text-sm uppercase placeholder:normal-case rounded-xl border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        <button type="submit" disabled={checking} className="px-4 py-2 rounded-xl text-sm font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-60">Apply</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700 mt-2">{error}</p>}
    </form>
  );
};

export default CouponField;
