// One clear English error message for API failures everywhere
// (login, guest booking, tracking, estimate, queue, admin).
export function apiErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  const status = error?.response?.status;
  const apiMessage = error?.response?.data?.message?.trim();
  const code = error?.code;

  if (code === "ECONNABORTED" || /timeout/i.test(error?.message || "")) {
    return "The server is taking too long to respond. It may be waking up. Please tap Retry.";
  }
  if (code === "ERR_NETWORK" || (!error?.response && error?.request)) {
    return "We couldn't reach the server. Please check your internet connection, then tap Retry.";
  }
  if (status === 429) {
    return apiMessage || "Too many attempts. Please wait a few minutes before trying again.";
  }
  if (status === 503) {
    return "The server is waking up. Please wait a few seconds, then tap Retry.";
  }
  if (status >= 500) {
    return "The server is temporarily unavailable. Please try again shortly.";
  }
  return apiMessage || fallback;
}

export function isRetryableApiError(error) {
  const status = error?.response?.status;
  return (
    error?.code === "ECONNABORTED" ||
    error?.code === "ERR_NETWORK" ||
    (!error?.response && Boolean(error?.request)) ||
    status === 429 ||
    status >= 500
  );
}
