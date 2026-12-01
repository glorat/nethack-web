// The site's third-party-licenses.txt: the notices written by hand for what isn't an npm package, such as what's compiled
// into the core, then a notice for each npm package the build bundles, from Vite's `build.license` data.

/** What Vite's `build.license` records of a bundled package. */
export interface BundledPackage {
  name: string;
  version: string;
  identifier?: string;
  text?: string;
}

/** The licences a bundled package may have, as SPDX identifiers: permissive, and asking only for their notice. */
export const SHIPPABLE = new Set(["MIT", "ISC", "0BSD", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "OFL-1.1"]);

const RULE = "=".repeat(78);

/** Why each package can't ship, if any can't: a licence not on the list, or no text to show for it. */
export function unshippable(packages: BundledPackage[]): string[] {
  return packages.flatMap(({ name, version, identifier, text }) => {
    const id = `${name}@${version}`;
    if (!identifier || !SHIPPABLE.has(identifier)) return [`${id} is under ${identifier ?? "no stated licence"}, which isn't one the site ships`];
    // Apache's text is the same for every package, and is shown once
    if (!text && identifier !== "Apache-2.0") return [`${id} has no licence file to show`];
    return [];
  });
}

/** The whole file: the hand-written notices, each bundled package's, and Apache's licence once for those without their own copy. */
export function thirdPartyNotices(handWritten: string, packages: BundledPackage[], apache: string): string {
  const notices = packages.map(({ name, version, text }) =>
    text ? `${name} ${version}, bundled into the site\n\n${text.trim()}` : `${name} ${version}, bundled into the site\n\nLicensed under the Apache License 2.0, at the end of this file.`,
  );
  const apacheShown = packages.some((p) => !p.text && p.identifier === "Apache-2.0") ? [`The Apache License 2.0, for the packages above that don't carry their own copy\n\n${apache.trim()}`] : [];
  return `${[handWritten.trim(), ...notices, ...apacheShown].join(`\n\n${RULE}\n\n`)}\n`;
}
