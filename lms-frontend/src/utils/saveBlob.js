/** Offer a file that was loaded with the session. A plain link would fail once the sign-in has to be renewed */
const saveBlob = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

export default saveBlob;
