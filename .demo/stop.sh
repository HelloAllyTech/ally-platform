#!/bin/bash
# Stops only the demo's three servers (by their ports). The containers keep running.
for p in 3094 8094 8194; do pid=$(lsof -nP -iTCP:$p -sTCP:LISTEN -t 2>/dev/null); [ -n "$pid" ] && kill $pid && echo "stopped :$p"; done
