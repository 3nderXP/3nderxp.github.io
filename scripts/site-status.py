#!/usr/bin/env python3
"""
Confere se o endereço público de cada projeto responde e grava assets/json/sites.json.

No navegador o portfólio só consegue saber se o servidor respondeu (o pedido é "no-cors",
não dá pra ler o código HTTP). Um site removido da Netlify, por exemplo, ainda responde,
só que com 404. Daqui dá pra ver o código, então o front usa este arquivo pra marcar como
"fora do ar" o que responde 404/410/5xx ou nem responde.

401/403/429 contam como no ar: costuma ser proteção contra robô, não site caído.

Só reescreve o arquivo quando algum status muda, pra Action não commitar à toa.
"""

import json
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
PROJECTS = ROOT / 'assets/json/projects.json'
OUTPUT = ROOT / 'assets/json/sites.json'
TIMEOUT = 15
OFFLINE_CODES = {404, 410}
HEADERS = {'User-Agent': 'Mozilla/5.0 (compatible; portfolio-status-check)'}


def public_urls(project):
    urls = []
    for key in ('site', 'link'):
        url = project.get(key)
        if url and url != '#' and urlparse(url).netloc != 'github.com':
            urls.append(url)
    return urls


def status_code(url):
    for method in ('HEAD', 'GET'):
        request = urllib.request.Request(url, method=method, headers=HEADERS)
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
                return response.status
        except urllib.error.HTTPError as error:
            # Alguns servidores não aceitam HEAD: tenta de novo com GET
            if method == 'HEAD' and error.code in (403, 405, 501):
                continue
            return error.code
        except Exception:
            return 0
    return 0


def main():
    projects = json.loads(PROJECTS.read_text(encoding='utf-8'))
    urls = sorted({url for project in projects for url in public_urls(project)})

    sites = {}
    for url in urls:
        code = status_code(url)
        online = code != 0 and code not in OFFLINE_CODES and code < 500
        sites[url] = {'code': code, 'online': online}
        print(f'{code or "---"}  {"no ar     " if online else "fora do ar"}  {url}')

    previous = json.loads(OUTPUT.read_text(encoding='utf-8')) if OUTPUT.exists() else {}

    if previous.get('sites') == sites:
        print('Nada mudou.')
        return

    data = {'checkedAt': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'sites': sites}
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, indent=4) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
