#!/bin/sh
# Mac: open Terminal, type "sh " (with the space), drag this file into the window, press Enter.
cd "$(dirname "$0")/app" || exit 1
P=8660
(sleep 2; open "http://127.0.0.1:$P/") &
echo "http://127.0.0.1:$P/   (Ctrl+C = stop)"
if command -v node >/dev/null 2>&1; then exec node tools/serve.mjs $P; fi
if [ -x /usr/bin/ruby ]; then exec /usr/bin/ruby -run -e httpd . -p $P -b 127.0.0.1; fi
exec python3 -m http.server $P --bind 127.0.0.1
