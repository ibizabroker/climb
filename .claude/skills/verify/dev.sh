#!/usr/bin/env bash
# Start, check, or stop the Vite dev server for one verification run.
# Usage: dev.sh start|doctor|stop <port>
set -euo pipefail

cmd="${1:-}"
port="${2:-}"
if [ -z "$cmd" ] || [ -z "$port" ]; then
	echo "usage: dev.sh start|doctor|stop <port>" >&2
	exit 2
fi

root="$(git rev-parse --show-toplevel)"
pidfile="/tmp/climb-dev-$port.pid"
logfile="/tmp/climb-dev-$port.log"

case "$cmd" in
start)
	if [ -e "$pidfile" ] && kill -0 "$(cat "$pidfile")" 2>/dev/null; then
		echo "dev server for port $port already started by this skill (pid $(cat "$pidfile"))"
		exit 0
	fi
	if curl -sf "http://localhost:$port/" >/dev/null 2>&1; then
		echo "port $port is owned by a process this skill did not start, pick another port" >&2
		exit 1
	fi
	cd "$root"
	nohup npm run dev -- --port "$port" --strictPort >"$logfile" 2>&1 &
	echo $! >"$pidfile"
	for _ in $(seq 1 30); do
		if curl -sf "http://localhost:$port/" >/dev/null 2>&1; then
			echo "ready http://localhost:$port/ (pid $(cat "$pidfile"), log $logfile)"
			exit 0
		fi
		sleep 1
	done
	echo "dev server did not answer in 30 s, see $logfile" >&2
	exit 1
	;;
doctor)
	[ -e "$pidfile" ] || { echo "no pidfile for port $port, this skill did not start it" >&2; exit 1; }
	kill -0 "$(cat "$pidfile")" 2>/dev/null || { echo "pid $(cat "$pidfile") is not running" >&2; exit 1; }
	curl -sf "http://localhost:$port/" | grep -q '<title>Climb</title>' ||
		{ echo "port $port does not serve the Climb page" >&2; exit 1; }
	echo "ok port=$port pid=$(cat "$pidfile") head=$(git -C "$root" rev-parse --short HEAD)"
	;;
stop)
	if [ -e "$pidfile" ]; then
		pid="$(cat "$pidfile")"
		pkill -P "$pid" 2>/dev/null || true
		kill "$pid" 2>/dev/null || true
		rm -f "$pidfile"
		echo "stopped pid $pid"
	else
		echo "nothing to stop for port $port"
	fi
	;;
*)
	echo "unknown command $cmd" >&2
	exit 2
	;;
esac
