#!/usr/bin/env bash
# Start a throwaway live environment for this worktree: a seeded Homebox container, an optional
# fake LLM, and the production build served by the backend. Stop it with scripts/live/down.sh.
#
#   scripts/live/up.sh [--hb-port N] [--app-port N] [--llm-port N] [--fake-llm] [--demo] [--no-build]
#                      [--printer-stub]
#
#   --hb-port    Homebox port (default: a free port)
#   --app-port   app port (default: a free port)
#   --fake-llm   start scripts/live/fake_llm.py and point the app at it (canned detections and chat)
#   --llm-port   fake LLM port (default: a free port)
#   --demo       HBC_DEMO_MODE=true
#   --no-build   serve the existing server/static instead of rebuilding the frontend
#   --printer-stub  load scripts/live/printer-stub.js before the app (a fake M110; set its mode
#                with `scripts/live/orca.sh <page> printer serial|none`)
#
# Without --fake-llm the app gets whatever HBC_LLM_* variables you export. One environment per
# worktree: state, logs and the capture test photo live in <worktree>/.live-env/.
set -euo pipefail

repo=$(cd "$(dirname "$0")/../.." && pwd)
state=$repo/.live-env
hb_port="" app_port="" llm_port="" fake_llm=0 demo=0 build=1 printer_stub=0
while [[ $# -gt 0 ]]; do
	case $1 in
		--hb-port) hb_port=$2; shift ;;
		--app-port) app_port=$2; shift ;;
		--llm-port) llm_port=$2; shift ;;
		--fake-llm) fake_llm=1 ;;
		--demo) demo=1 ;;
		--no-build) build=0 ;;
		--printer-stub) printer_stub=1 ;;
		-h | --help) sed -n '2,18p' "$0"; exit 0 ;;
		*) echo "unknown option: $1" >&2; exit 2 ;;
	esac
	shift
done

if [[ -f $state/state.env ]]; then
	echo "A live environment is already recorded in $state; run scripts/live/down.sh first." >&2
	exit 1
fi

free_port() { python3 -c 'import socket; s=socket.socket(); s.bind(("", 0)); print(s.getsockname()[1])'; }
check_port() {
	python3 -c 'import socket,sys; s=socket.socket(); s.bind(("", int(sys.argv[1])))' "$1" 2>/dev/null ||
		{ echo "Port $1 is in use; pick another." >&2; exit 1; }
}
hb_port=${hb_port:-$(free_port)}
app_port=${app_port:-$(free_port)}
check_port "$hb_port"
check_port "$app_port"
if ((fake_llm)); then
	llm_port=${llm_port:-$(free_port)}
	check_port "$llm_port"
fi

wait_http() { # url, seconds
	for _ in $(seq "$2"); do curl -fsS -o /dev/null "$1" 2>/dev/null && return 0; sleep 1; done
	echo "Timed out waiting for $1" >&2; return 1
}

mkdir -p "$state"
record() { echo "$1" >>"$state/state.env"; }
trap 'echo "up.sh failed; tearing down (logs in $state)." >&2; "$repo/scripts/live/down.sh" --keep-logs' ERR

# Homebox: same image and pepper as tests/conftest.py.
image=$(sed -n 's/^HOMEBOX_IMAGE = "\(.*\)"/\1/p' "$repo/tests/conftest.py")
container=hbc-live-$hb_port
record "CONTAINER=$container"
docker run -d --name "$container" -p "127.0.0.1:$hb_port:7745" \
	-e HBOX_MODE=production -e HBOX_OPTIONS_ALLOW_REGISTRATION=true \
	-e HBOX_AUTH_API_KEY_PEPPER=homebox-companion-test-pepper-value-at-least-32-bytes \
	"$image" >/dev/null
hb_url=http://127.0.0.1:$hb_port
wait_http "$hb_url/api/v1/status" 90
echo "Seeding Homebox..."
(cd "$repo" && uv run --no-sync python scripts/live/seed.py --homebox-url "$hb_url" --out "$state")

app_env=(HBC_HOMEBOX_URL="$hb_url" HBC_DISABLE_UPDATE_CHECK=true)
((demo)) && app_env+=(HBC_DEMO_MODE=true)
if ((fake_llm)); then
	setsid python3 -I "$repo/scripts/live/fake_llm.py" "$llm_port" >"$state/fake-llm.log" 2>&1 &
	record "LLM_PID=$!"
	app_env+=(HBC_LLM_API_KEY=sk-fake-not-real HBC_LLM_API_BASE="http://127.0.0.1:$llm_port/v1")
fi

if ((build)); then
	echo "Building the frontend..."
	[[ -d $repo/frontend/node_modules ]] || npm --prefix "$repo/frontend" ci --no-audit --no-fund >"$state/npm.log" 2>&1
	npm --prefix "$repo/frontend" run build >"$state/build.log" 2>&1
	rm -rf "$repo/server/static"
	cp -R "$repo/frontend/build" "$repo/server/static"
	record "STATIC=$repo/server/static"
fi
[[ -f $repo/server/static/index.html ]] || { echo "No server/static build; drop --no-build." >&2; false; }
if ((printer_stub)); then
	cp "$repo/scripts/live/printer-stub.js" "$repo/server/static/__printer-stub.js"
	grep -q __printer-stub.js "$repo/server/static/index.html" ||
		sed -i 's|<head>|<head><script src="/__printer-stub.js"></script>|' "$repo/server/static/index.html"
fi

# Run from the state dir so the app's data/ (settings.yaml) and .env lookups stay out of the worktree.
env -C "$state" "${app_env[@]}" setsid uv run --project "$repo" --no-sync \
	uvicorn --app-dir "$repo" server.app:app --host 127.0.0.1 --port "$app_port" >"$state/app.log" 2>&1 &
record "APP_PID=$!"
app_url=http://127.0.0.1:$app_port
wait_http "$app_url/" 60
trap - ERR

cat <<EOF

Live environment up (state: $state/state.env)
  App        $app_url$( ((demo)) && echo "  (demo mode)")
  Homebox    $hb_url  (container $container)
  Fake LLM   $( ((fake_llm)) && echo "http://127.0.0.1:$llm_port/v1" || echo "off")
  Login      reviewer@example.com / reviewer-pass-123   (11 items, nested locations)
             empty@example.com / empty-pass-123         (no items)
  Photo      $state/test-photo.jpg   (for Capture)
  Printer    $( ((printer_stub)) && echo "stub loaded; off until a mode is set" || echo "real browser APIs")
  Logs       $state/*.log
  Stop       scripts/live/down.sh
EOF
