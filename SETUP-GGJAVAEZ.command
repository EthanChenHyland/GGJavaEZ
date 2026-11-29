#!/bin/bash

script_dir="$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)" || exit 1
GGJAVAEZ_DIR="$script_dir" /bin/bash "$script_dir/bootstrap-new-mac.sh"
result=$?
if (( result != 0 )) && [[ -t 0 ]]; then
  printf '\nPress Return to close this window. '
  read -r unused
fi
exit "$result"
