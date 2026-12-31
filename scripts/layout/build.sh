#!/bin/sh
# Bundle the entry points of the harness for Node, with the rolldown that ships with Vite.
set -e
cd "$(dirname "$0")/../.."
for f in run search sheet; do
	npx rolldown "scripts/layout/$f.ts" --platform node --format esm --file "scripts/layout/out/$f.mjs" --log-level warn
done
