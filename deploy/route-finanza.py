"""Switch only the FinanzaAI upstreams in the shared Hostinger Nginx config."""
import sys
from pathlib import Path


config = Path(sys.argv[1]).read_text()
server, separator, rest = config.partition("\n}\n")
if not separator or "server_name finanzaai.tech api.finanzaai.tech;" not in server:
    sys.exit("FinanzaAI HTTPS server block not found at the expected location")

legacy_api = "proxy_pass http://127.0.0.1:3000/v1/;"
legacy_assets = "root /opt/finanza/frontend/dist;\n        try_files $uri $uri/ =404;"
legacy_home = "root /opt/finanza/frontend/dist;\n        try_files $uri $uri/ /index.html;"
new_api = "proxy_pass http://127.0.0.1:3100/v1/;"
new_web = "proxy_pass http://127.0.0.1:3180;"
if server.count(new_api) == 2 and server.count(new_web) == 2:
    sys.stdout.write(config)
    sys.exit(0)
if server.count(legacy_api) != 2 or any(
    server.count(block) != 1 for block in (legacy_assets, legacy_home)
):
    sys.exit("FinanzaAI Nginx routes differ from the expected legacy layout")
server = server.replace(legacy_api, new_api)
server = server.replace(legacy_assets, new_web).replace(legacy_home, new_web)
sys.stdout.write(server + separator + rest)
