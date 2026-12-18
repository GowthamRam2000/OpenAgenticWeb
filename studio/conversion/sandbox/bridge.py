"""Pipe stdin/stdout to a loopback port inside a network-less container."""

import os, socket, sys, threading

port = int(sys.argv[1])
if not 1 <= port <= 65535:
    raise SystemExit(2)
conn = socket.create_connection(("127.0.0.1", port), timeout=10)
conn.settimeout(None)


def upstream():
    while data := os.read(0, 65536):
        conn.sendall(data)
    conn.shutdown(socket.SHUT_WR)


threading.Thread(target=upstream, daemon=True).start()
while data := conn.recv(65536):
    os.write(1, data)
