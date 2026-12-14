"""Double-click entry point: start the local server and open the browser."""

import socket
import sys
import threading
import webbrowser

from .server import App

PORT = 8765


def port_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        return s.connect_ex(("127.0.0.1", port)) == 0


def main() -> int:
    url = f"http://127.0.0.1:{PORT}/"
    if port_in_use(PORT):
        # Already running: just bring the window back.
        webbrowser.open(url)
        return 0
    app = App()
    httpd = app.serve(PORT)
    threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    if sys.stdout:  # no console when started as a Mac app
        print(f"Lead Finder is running at {url} (close with the Quit button)")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
