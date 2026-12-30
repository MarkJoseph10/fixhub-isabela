// A 401 only proves the token sent with that request is invalid. If the
// stored token changed since the request was sent (the user signed in
// again while a slow session check or background poll was in flight),
// the failure belongs to the old session: it must not clear the new
// token or bounce the user back to the login page.
export function shouldHandleUnauthorized(sentToken, currentToken) {
  return (sentToken || "") === (currentToken || "");
}
