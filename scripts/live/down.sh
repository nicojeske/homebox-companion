#!/usr/bin/env bash
# Stop exactly what scripts/live/up.sh recorded for this worktree, then delete its state.
#
#   scripts/live/down.sh [--keep-logs]
set -uo pipefail

repo=$(cd "$(dirname "$0")/../.." && pwd)
state=$repo/.live-env
keep_logs=0
[[ ${1:-} == --keep-logs ]] && keep_logs=1

if [[ ! -f $state/state.env ]]; then
	echo "Nothing recorded in $state; nothing to stop."
	exit 0
fi

CONTAINER="" APP_PID="" LLM_PID="" STATIC=""
# shellcheck disable=SC1091
source "$state/state.env"

stop_group() { # name pid: up.sh started each process as its own process group leader
	local name=$1 pid=$2
	[[ -n $pid ]] || return 0
	# Only signal a group this pid still leads, so a recycled pid never takes an unrelated group down.
	if [[ $(ps -o pgid= -p "$pid" 2>/dev/null | tr -d ' ') != "$pid" ]]; then
		echo "$name (pid $pid) was not running"
		return 0
	fi
	kill -TERM -- "-$pid"
	for _ in $(seq 20); do kill -0 -- "-$pid" 2>/dev/null || break; sleep 0.25; done
	kill -KILL -- "-$pid" 2>/dev/null || true
	echo "Stopped $name (pid $pid)"
}
stop_group app "$APP_PID"
stop_group "fake LLM" "$LLM_PID"
if [[ -n $CONTAINER ]]; then
	docker rm -f "$CONTAINER" >/dev/null 2>&1 && echo "Removed container $CONTAINER"
fi
if [[ -n $STATIC && $STATIC == "$repo/server/static" ]]; then
	rm -rf "$STATIC" && echo "Removed server/static"
fi

if ((keep_logs)); then
	rm -f "$state/state.env"
else
	rm -rf "$state"
fi
