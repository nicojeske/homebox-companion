#!/usr/bin/env bash
# Drive one Orca browser tab for live checks. Every load re-adds <meta name="darkreader-lock">,
# so Orca's Dark Reader does not repaint the Day theme.
#
#   scripts/live/orca.sh <page-id> go <url>   navigate, then lock out Dark Reader
#   scripts/live/orca.sh <page-id> reload     reload, then lock out Dark Reader
#   scripts/live/orca.sh <page-id> fresh      unregister service workers, clear caches, reload
#   scripts/live/orca.sh <page-id> audit      run audit.mjs on the page, print its JSON
#   scripts/live/orca.sh <page-id> eval <js>  print the value of a JS expression
#   scripts/live/orca.sh <page-id> printer <serial|none|off>  set the stub printer's mode, then
#                                             reload (needs up.sh --printer-stub)
#
# <page-id> is result.browserPageId from `orca tab create --url <app-url> --json`, run without
# --worktree so the tab lands in the Orca workspace your terminal belongs to.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
[[ $# -ge 2 ]] || { sed -n '2,14p' "$0"; exit 2; }
page=$1 cmd=$2
shift 2

LOCK="(()=>{if(!document.querySelector('meta[name=darkreader-lock]')){const m=document.createElement('meta');m.name='darkreader-lock';document.head.appendChild(m)}return document.documentElement.getAttribute('data-darkreader-mode')})()"
UNSW="(async()=>{const r=await navigator.serviceWorker.getRegistrations();await Promise.all(r.map(x=>x.unregister()));const k=await caches.keys();await Promise.all(k.map(x=>caches.delete(x)));return r.length+' workers, '+k.length+' caches'})()"

js() {
	orca eval --page "$page" --expression "$1" --json |
		python3 -c 'import sys,json; d=json.load(sys.stdin); r=d.get("result") or {}; print(r.get("result", r)) if d.get("ok") else sys.exit("orca: " + str(d.get("error")))'
}
settle() { sleep 0.4; js "$LOCK" >/dev/null; sleep "${1:-1.5}"; }

case "$cmd" in
	go) orca goto --page "$page" --url "$1" --json >/dev/null; settle "${2:-}" ;;
	reload) orca reload --page "$page" --json >/dev/null; settle "${1:-}" ;;
	fresh) js "$UNSW"; orca reload --page "$page" --json >/dev/null; settle "${1:-}" ;;
	audit) js "$(node "$here/audit.mjs")" ;;
	eval) js "$1" ;;
	printer)
		case $1 in
			serial | none) js "localStorage.setItem('__printerStub','$1')" >/dev/null ;;
			off) js "localStorage.removeItem('__printerStub')" >/dev/null ;;
			*) echo "printer mode: serial, none or off" >&2; exit 2 ;;
		esac
		orca reload --page "$page" --json >/dev/null; settle "${2:-}" ;;
	*) echo "unknown command: $cmd" >&2; exit 2 ;;
esac
