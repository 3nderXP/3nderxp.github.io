#!/usr/bin/env python3
"""
Gera assets/json/github.json com os repositórios públicos do perfil, já ordenados pra
seção "Direto do GitHub" por estatísticas: estrelas (x10), forks (x6), commits (escala log,
pra repo com 500 commits não engolir o resto) e atividade recente (+6 até 90 dias, +3 até 1 ano).

Usa a API GraphQL do GitHub, que exige token: GITHUB_TOKEN (na Action já existe) ou,
localmente, o token do GitHub CLI (gh auth token).

Uso: python3 scripts/github-data.py
"""

import datetime
import json
import math
import os
import pathlib
import subprocess
import urllib.request

USER = "3nderXP"
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "assets" / "json" / "github.json"
PROJECTS = ROOT / "assets" / "json" / "projects.json"

QUERY = """
query($login: String!) {
  user(login: $login) {
    pinnedItems(first: 6, types: REPOSITORY) { nodes { ... on Repository { name } } }
    repositories(first: 100, privacy: PUBLIC, ownerAffiliations: OWNER, isFork: false, orderBy: {field: PUSHED_AT, direction: DESC}) {
      nodes {
        name description url homepageUrl isArchived pushedAt
        stargazerCount forkCount
        primaryLanguage { name color }
        repositoryTopics(first: 4) { nodes { topic { name } } }
        defaultBranchRef { target { ... on Commit { history { totalCount } } } }
      }
    }
  }
}
"""


def token():
    if os.environ.get("GITHUB_TOKEN"):
        return os.environ["GITHUB_TOKEN"]
    return subprocess.run(["gh", "auth", "token"], capture_output=True, text=True, check=True).stdout.strip()


def query():
    request = urllib.request.Request(
        "https://api.github.com/graphql",
        data=json.dumps({"query": QUERY, "variables": {"login": USER}}).encode(),
        headers={"Authorization": f"Bearer {token()}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        body = json.load(response)
    if body.get("errors"):
        raise SystemExit(f"GitHub respondeu com erro: {body['errors']}")
    return body["data"]["user"]


def featured_names():
    """Repositórios que aparecem como projeto no portfólio também contam como destaque"""
    names = set()
    for project in json.loads(PROJECTS.read_text(encoding="utf-8")):
        for url in (project.get("link") or "", project.get("site") or ""):
            parts = url.rstrip("/").split("/")
            if "github.com" in url and len(parts) >= 5:
                names.add(parts[4].lower())
            elif ".github.io/" in url and len(parts) >= 4:
                names.add(parts[3].lower())
    return names


def score(repo, now):
    days = (now - datetime.datetime.fromisoformat(repo["pushedAt"].replace("Z", "+00:00"))).days
    recency = 6 if days <= 90 else 3 if days <= 365 else 0
    return repo["stars"] * 10 + repo["forks"] * 6 + math.log2(repo["commits"] + 1) * 4 + recency


def main():
    data = query()
    pinned = [node["name"] for node in data["pinnedItems"]["nodes"]]
    featured = featured_names()
    now = datetime.datetime.now(datetime.timezone.utc)

    repos = []
    for node in data["repositories"]["nodes"]:
        if node["isArchived"] or node["name"].lower() == USER.lower():
            continue
        history = ((node.get("defaultBranchRef") or {}).get("target") or {}).get("history") or {}
        repo = {
            "name": node["name"],
            "description": node["description"],
            "url": node["url"],
            "homepage": node["homepageUrl"] or None,
            "language": (node["primaryLanguage"] or {}).get("name"),
            "languageColor": (node["primaryLanguage"] or {}).get("color"),
            "topics": [item["topic"]["name"] for item in node["repositoryTopics"]["nodes"]],
            "stars": node["stargazerCount"],
            "forks": node["forkCount"],
            "commits": history.get("totalCount", 0),
            "pushedAt": node["pushedAt"],
            "pinned": node["name"] in pinned,
            "featured": node["name"] in pinned or node["name"].lower() in featured,
        }
        repo["score"] = round(score(repo, now), 2)
        repos.append(repo)

    # Só pelas estatísticas; fixado no perfil vira selo, não muda a posição
    repos.sort(key=lambda repo: (-repo["score"], -repo["commits"], repo["name"].lower()))

    OUTPUT.write_text(json.dumps({"user": USER, "repos": repos}, ensure_ascii=False, indent=4) + "\n", encoding="utf-8")
    print(f"{len(repos)} repositórios salvos em {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
