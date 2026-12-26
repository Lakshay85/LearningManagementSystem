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
        <button onClick={() => onQuote(null)} aria-label="Remove the code" className="p-1 rounded text-slate-500 hover:bg-slate-200"><X className="w-4 h-4" /></button>
      </p>
    );
  }
  if (!isOpen) return <button onClick={() => setIsOpen(true)} className="link text-sm">I have a discount code</button>;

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
        <input autoFocus required aria-label="Discount code" placeholder="Discount code" maxLength={60} value={code} onChange={(event) => setCode(event.target.value)} className="input flex-1 min-w-0 uppercase placeholder:normal-case" />
        <button type="submit" disabled={checking} className="btn btn-secondary h-10">Apply</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700 mt-2">{error}</p>}
    </form>
  );
};

export default CouponField;
