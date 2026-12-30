export function getRoleHomePath(user) {
  if (user?.role === "admin") {
    return "/admin";
  }

  // Phase 2: seller accounts are disabled; everyone else lands on repairs.
  return user ? "/repairs" : "/";
}

export function resolvePostAuthRedirect(user, requestedPath = "") {
  const normalizedPath = typeof requestedPath === "string" ? requestedPath.trim() : "";

  if (normalizedPath && !normalizedPath.startsWith("/auth") && normalizedPath !== "/download") {
    return normalizedPath;
  }

  return getRoleHomePath(user);
}
