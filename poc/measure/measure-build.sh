#!/usr/bin/env bash
# Time build.rs vs proc macro over the inner-loop edits. Prints one line per scenario.
set -uo pipefail
cd "$(dirname "$0")/.."
ms() { local s=$(date +%s%N); "$@" >/tmp/m.log 2>&1; local rc=$?; echo "$(( ($(date +%s%N)-s)/1000000 ))ms$([ $rc = 0 ] || echo ' FAILED')"; }
rebuilt() { grep -qE "(Compiling|Checking) $1" /tmp/m.log && echo "recompiled" || echo "not recompiled"; }
for project in small large; do
  P=/tmp/proj-$project; first=$(ls $P/components | head -1); comp=${first%.vue}
  printf '//! The components compiled by a proc macro while this crate compiles.\nferrovue_macros::components!("%s");\n' "$P" > app-macro/src/lib.rs
  export POC_PROJECT=$P
  for app in app-buildrs app-macro; do
    for cmd in build check; do
      cargo $cmd -q -p $app >/dev/null 2>&1
      cargo clean -q -p $app >/dev/null 2>&1; cargo $cmd -q -p ferrovue >/dev/null 2>&1
      echo "$project $app $cmd cold: $(ms cargo $cmd -p $app)"
      echo "$project $app $cmd no-op: $(ms cargo $cmd -p $app) ($(rebuilt $app))"
      echo "// edit $(date +%s%N)" >> $app/src/lib.rs
      echo "$project $app $cmd edit .rs: $(ms cargo $cmd -p $app)"
      sed -i '$d' $app/src/lib.rs
      sed -i "0,/<template>/s//<template>\n  <!-- edit $(date +%s%N) -->/" $P/components/$first
      echo "$project $app $cmd edit .vue: $(ms cargo $cmd -p $app) ($(rebuilt $app))"
      sed -i '/<!-- edit /d' $P/components/$first
      cargo $cmd -q -p $app >/dev/null 2>&1
      cp $P/components/$first $P/components/Added$cmd${app//-/}.vue
      echo "$project $app $cmd add .vue: $(ms cargo $cmd -p $app) ($(rebuilt $app))"
      rm $P/components/Added$cmd${app//-/}.vue
      cargo $cmd -q -p $app >/dev/null 2>&1
    done
  done
done
