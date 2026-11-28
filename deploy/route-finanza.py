"""Configure the FinanzaAI upstreams without changing the other sites."""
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

if server.count(legacy_api) == 2 and all(
    server.count(block) == 1 for block in (legacy_assets, legacy_home)
):
    server = server.replace(legacy_api, new_api)
    server = server.replace(legacy_assets, new_web).replace(legacy_home, new_web)
if server.count(new_api) != 2:
    sys.exit("FinanzaAI API routes differ from the expected layout")

old_assets = f'''location /assets/ {{
        client_max_body_size 15m;
        expires 1y;
        add_header Cache-Control "public, immutable";
        {new_web}
    }}'''
new_assets = '''location /assets/ {
        client_max_body_size 15m;
        expires 1y;
        add_header Cache-Control "public, immutable";
        root /var/www/finanzaai.tech/asset-cache;
        try_files $uri =404;
    }'''
old_home = f'''location / {{
        client_max_body_size 15m;
        {new_web}
    }}'''
new_home = f'''location / {{
        client_max_body_size 15m;
        {new_web}
        proxy_hide_header Cache-Control;
        add_header Cache-Control "no-store" always;
    }}'''
for old_block, new_block in ((old_assets, new_assets), (old_home, new_home)):
    if server.count(old_block) == 1:
        server = server.replace(old_block, new_block)
    elif server.count(new_block) != 1:
        sys.exit("FinanzaAI frontend routes differ from the expected layout")

sys.stdout.write(server + separator + rest)
