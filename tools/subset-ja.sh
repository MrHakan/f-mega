#!/bin/sh
# Rebuilds the small Japanese font files after editing js/i18n.js.
# Needs: pip install fonttools brotli, and the @fontsource/m-plus-1p package folder as $1.
set -e; cd "$(dirname "$0")/.."
for w in 500 700 900; do
  python3 -m fontTools.subset "$1/files/m-plus-1p-japanese-$w-normal.woff2" --text-file=js/i18n.js --flavor=woff2 --output-file="fonts/mplus1p-$w-subset.woff2"
done
