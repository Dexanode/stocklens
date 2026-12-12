export function marketStatusCopy(status, updatedAt) {
  const parsed = Date.parse(updatedAt || "");
  const timestamp = Number.isFinite(parsed)
    ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(parsed))
    : null;
  if (status === "unavailable") return { time: "NAV reference unavailable", explanation: "No usable NAV reference is available for this asset." };
  if (status === "unknown") return { time: timestamp ? `Source timestamp: ${timestamp} (unverified)` : "Source timestamp unavailable", explanation: "NAV freshness cannot be verified. Treat this reference with caution." };
  return {
    time: timestamp ? `Source updated ${timestamp} (your local time)` : "Source timestamp unavailable",
    explanation: status === "delayed"
      ? "The source timestamp is over one hour old. This NAV may not reflect current market conditions."
      : "This NAV is a reference, not a bid, ask, or guaranteed fill price.",
  };
}

export function changeUnavailableCopy(hasNav) {
  return hasNav
    ? "Price change is unavailable because a usable comparison was not provided."
    : "Price change is unavailable while the NAV reference is unavailable.";
}
