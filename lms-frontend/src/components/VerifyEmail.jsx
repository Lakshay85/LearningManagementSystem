import { useEffect, useState } from "react";
import authApi from "../utils/authApi";
import useLinkToken from "../hooks/useLinkToken";
import { useAuth } from "../hooks/useAuth";
import AccountPage, { AccountNotice } from "./AccountPage";

const VerifyEmail = () => {
  const token = useLinkToken();
  const { refreshUser } = useAuth();
  const [result, setResult] = useState(token ? null : { isError: true, text: "This link is not complete. Open it from the email again." });

  useEffect(() => {
    if (!token) return;
    authApi
      .verifyEmail(token)
      .then(() => {
        setResult({ text: "Your email address is confirmed. Thank you!" });
        refreshUser({ quiet: true });
      })
      .catch((err) =>
        setResult({
          isError: true,
          text: `${err?.message || "Your address could not be confirmed."} You can get a new link after signing in.`,
        })
      );
  }, [token, refreshUser]);

  return (
    <AccountPage title="Confirm your email">
      {result ? (
        <AccountNotice isError={result.isError}>{result.text}</AccountNotice>
      ) : (
        <p role="status" className="text-sm text-slate-600">One moment...</p>
      )}
    </AccountPage>
  );
};

export default VerifyEmail;
