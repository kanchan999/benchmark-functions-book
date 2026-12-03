#!/bin/zsh
set -e
cd -- "$(dirname -- "$0")"
if [[ ! -f dist/index.html ]]; then
  printf 'Build the site first: pnpm install --frozen-lockfile && pnpm run build\n'
  printf 'See README.md for setup instructions.\n'
  read -r '?Press Return to close.'
  exit 1
fi
printf 'Benchmark Explorer\nOpen http://127.0.0.1:4321/ in your browser.\nKeep this window open. Press Control-C to stop the preview.\n\n'
exec /usr/bin/env python3 -m http.server 4321 --bind 127.0.0.1 --directory dist
