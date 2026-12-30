/** A path on this site. GitHub Pages serves it from a folder, so links can't assume the root. */
export const url = (path: string) => import.meta.env.BASE_URL.replace(/\/$/, '') + path
