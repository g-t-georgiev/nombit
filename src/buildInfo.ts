/**
 * The branch a preview build was made from (GitHub Pages builds every branch: see
 * .github/workflows/pages.yml); empty for local builds.
 */
export const BUILD_BRANCH = (import.meta.env.VITE_BUILD_BRANCH as string | undefined) ?? "";
