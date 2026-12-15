#!/bin/sh
# Runs a download up to 3 times, for CI: `sh tools/retry.sh npm ci`. A mirror that drops one connection says nothing
# about the change being tested. Never for a test, where a pass on the second try would hide a fault.
# RETRY_WAIT is the seconds before the second try, twice that before the third.
try=1
until "$@"; do
  [ "$try" -lt 3 ] || exit 1
  echo "::notice title=Download tried again::try $try of 3 failed: $*"
  sleep $((${RETRY_WAIT:-10} * try))
  try=$((try + 1))
done
