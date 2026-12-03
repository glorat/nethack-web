#!/bin/bash
# Lists every shared library the AppImage carries, with the Ubuntu package it comes from, its version and its licence,
# for publishing beside the AppImage: scripts/bundled-libraries.sh <AppDir> > bundled-libraries.txt
set -euo pipefail
appdir=$1
echo "Shared libraries in the nethack.app AppImage, from Ubuntu $(. /etc/os-release && echo "$VERSION_ID"), with their packages"
echo "and licences. Each package's source is at https://launchpad.net/ubuntu/+source/<source package>, at the version shown."
echo
packages=$(find "$appdir/usr/lib" -name '*.so*' -printf '%f\n' | sort -u | while read -r lib; do
  dpkg -S "*/$lib" 2>/dev/null | head -1 | cut -d: -f1 || true
done | sort -u)
[ -n "$packages" ] || { echo "no packages found for the AppImage's libraries" >&2; exit 1; }
for pkg in $packages; do
  echo "=============================================================================="
  echo
  dpkg-query -W -f='${Package} ${Version}, source package ${source:Package}\n' "$pkg"
  echo
  cat "/usr/share/doc/$pkg/copyright" 2>/dev/null || echo "(no copyright file in /usr/share/doc/$pkg)"
  echo
done
