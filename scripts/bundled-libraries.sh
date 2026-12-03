#!/bin/bash
# Lists every shared library the AppImage carries, with the Ubuntu package it comes from, that package's source and its
# licence: scripts/bundled-libraries.sh <AppDir>. It stops if a library belongs to no package, so none goes unlisted.
set -euo pipefail
appdir=$1

# the package that owns the library of this name: its real file's, as the bundler copies the file a -dev package's link
# names (libgio-2.0.so), and not a -dev or debug package's
owner() {
  local path real
  dpkg -S "*/$1" 2>/dev/null | sed -n 's|^.*: \(/.*\)$|\1|p' | while read -r path; do
    # the link's target file, in the folder dpkg knows it by (/lib is /usr/lib on Ubuntu, but dpkg records either)
    real=$(dirname "$path")/$(basename "$(readlink -f "$path")") || continue
    # dpkg -S prints "pkg[:arch][, pkg2[:arch]]: /path"
    dpkg -S "$real" 2>/dev/null | sed -n 's|: /.*||p' | tr ',' '\n' | sed 's/^ *//'
  done | grep -v -E -- '-(dev|dbg|dbgsym)(:|$)' | head -n 1 || true
}

packages=()
missing=()
while IFS= read -r lib; do
  pkg=$(owner "$lib")
  if [ -n "$pkg" ]; then packages+=("$pkg"); else missing+=("$lib"); fi
done < <(find "$appdir" -type f \( -name '*.so' -o -name '*.so.*' \) -printf '%f\n' | sort -u)

if [ ${#missing[@]} -gt 0 ]; then
  echo "no package owns these libraries in the AppImage, so their licences can't be listed: ${missing[*]}" >&2
  exit 1
fi
[ ${#packages[@]} -gt 0 ] || { echo "found no libraries in $appdir" >&2; exit 1; }

echo "Shared libraries in the nethack.app AppImage, from Ubuntu $(. /etc/os-release && echo "$VERSION_ID"), with their packages"
echo "and licences. Each one's source is Ubuntu's source package, at https://launchpad.net/ubuntu/+source/<source package>/<source version>."
echo
for pkg in $(printf '%s\n' "${packages[@]}" | sort -u); do
  echo "=============================================================================="
  echo
  dpkg-query -W -f='${Package} ${Version}: source package ${source:Package}, source version ${source:Version}\n' "$pkg"
  echo
  cat "/usr/share/doc/${pkg%%:*}/copyright" 2>/dev/null || { echo "no copyright file for $pkg" >&2; exit 1; }
  echo
done
