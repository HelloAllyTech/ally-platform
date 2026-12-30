/**
 * The route as we name it (`/v1/users/:id`), or null for a path that is not one of our endpoints:
 * a catch-all, or the entry Nest adds for a middleware (`/api$`).
 */
export const routeTemplate = (path: unknown): string | null =>
  typeof path === 'string' && !/[*$]/.test(path)
    ? path.replace(/^\/api(?=\/)/, '')
    : null;
