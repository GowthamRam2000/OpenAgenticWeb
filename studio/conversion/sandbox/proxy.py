"""HTTPS CONNECT proxy that only reaches public package registry hosts.

Runs in its own container during the install phase. The install container sits
on an internal network whose only reachable peer is this proxy.
"""

import ipaddress, socket, sys, threading

ALLOW = frozenset(sys.argv[1].split(","))


def public(host):
    addrs = {a[4][0] for a in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)}
    ips = sorted((ipaddress.ip_address(a) for a in addrs), key=lambda ip: ip.version)
    # Every answer must be public; connect over IPv4 when offered (no v6 route in Docker Desktop).
    return ips and all(ip.is_global for ip in ips) and ips[0]


def pump(src, dst):
    try:
        while data := src.recv(65536):
            dst.sendall(data)
    except OSError:
        pass
    finally:
        for s in (src, dst):
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass


def handle(client):
    try:
        head = b""
        while b"\r\n\r\n" not in head and len(head) < 8192:
            chunk = client.recv(4096)
            if not chunk:
                return
            head += chunk
        method, target, _ = head.split(b"\r\n", 1)[0].decode("latin-1").split(" ", 2)
        host, _, port = target.rpartition(":")
        ip = method == "CONNECT" and port == "443" and host in ALLOW and public(host)
        if not ip:
            print("deny", method, target[:200], flush=True)
            client.sendall(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n")
            return client.close()
        # Connect to the address that was vetted, never re-resolve.
        remote = socket.create_connection((str(ip), 443), timeout=20)
        remote.settimeout(None)
        print("allow", host, flush=True)
        client.sendall(b"HTTP/1.1 200 Connection established\r\n\r\n")
        threading.Thread(target=pump, args=(remote, client), daemon=True).start()
        pump(client, remote)
    except (OSError, ValueError):
        client.close()


srv = socket.create_server(("0.0.0.0", 3128))
print("ready", flush=True)
while True:
    c, _ = srv.accept()
    threading.Thread(target=handle, args=(c,), daemon=True).start()
