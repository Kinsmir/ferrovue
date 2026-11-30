#!/usr/bin/env bash
# The entries of .cargo/mutants-equivalent.txt and .cargo/mutants-timeout.txt that name the mutants
# cargo-mutants lists on stdin (`file:line:column: mutation`), sorted: the file and mutation without
# the line and column, then the source line the mutant starts on, its spaces collapsed. Run from the
# repository's root, on the source cargo-mutants mutated.
set -euo pipefail
while IFS= read -r mutant; do
  if [[ "$mutant" =~ ^([^:]+):([0-9]+):[0-9]+:\ (.*)$ ]]; then
    line=$(sed -n "${BASH_REMATCH[2]}p" "${BASH_REMATCH[1]}" | tr -s ' \t' ' ' | sed -e 's/^ //' -e 's/ $//')
    printf '%s: %s at line: %s\n' "${BASH_REMATCH[1]}" "${BASH_REMATCH[3]}" "$line"
  fi
done | sort
