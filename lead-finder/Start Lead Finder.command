#!/bin/bash
# Fallback starter: runs Lead Finder from source with the Mac's python3.
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null 2>&1; then
  osascript -e 'display dialog "Python 3 is missing. Please use the Lead Finder app instead, or install Python from python.org." buttons {"OK"}'
  exit 1
fi
python3 -m pip install --quiet --user certifi >/dev/null 2>&1
exec python3 run_app.py
