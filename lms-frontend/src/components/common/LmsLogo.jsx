/** The mark: a graduation cap, flat, so that it stays clear at 16 pixels */
const LmsLogo = ({ size = 32, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={`shrink-0 ${className}`} role="img" aria-label="LMS Enterprise">
    <rect width="48" height="48" rx="11" fill="#224BD4" />
    <path d="M24 11 42 19.5 24 28 6 19.5Z" fill="#fff" />
    <path d="M13 25.6v6.1c0 2.9 4.9 5.8 11 5.8s11-2.9 11-5.8v-6.1l-11 5.2-11-5.2Z" fill="#B9CDFF" />
    <path d="M39.5 21v9.2" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
    <circle cx="39.5" cy="33" r="2.1" fill="#F2BF51" />
  </svg>
);

export default LmsLogo;
