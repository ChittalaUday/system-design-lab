/** A path on this site. GitHub Pages serves it from a folder, so links can't assume the root, and pages end in a slash to save a redirect. */
export const url = (path: string) => import.meta.env.BASE_URL.replace(/\/$/, '') + path.replace(/^(\/learn\/[^/#]+)(?=#|$)/, '$1/')
