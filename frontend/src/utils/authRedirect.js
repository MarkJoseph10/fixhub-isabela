export function getRoleHomePath(user) {
  if (user?.role === "admin") {
    return "/admin";
  }

  if (user?.role === "technician") {
    return "/technician";
  }

  // Phase 2: seller accounts are disabled; everyone else lands on repairs.
  return user ? "/repairs" : "/";
}

export function resolvePostAuthRedirect(user, requestedPath = "") {
  const normalizedPath = typeof requestedPath === "string" ? requestedPath.trim() : "";

  if (normalizedPath && !normalizedPath.startsWith("/auth") && normalizedPath !== "/download") {
    // Role walls: technicians never land in admin/customer areas and
    // customers never land in technician/admin areas via a saved link.
    if (user?.role === "technician" && !normalizedPath.startsWith("/technician") && normalizedPath !== "/profile") return "/technician";
    if (user?.role === "customer" && (normalizedPath.startsWith("/admin") || normalizedPath.startsWith("/technician"))) return "/repairs";
    return normalizedPath;
  }

  return getRoleHomePath(user);
}
