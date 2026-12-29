"""Detect common credential formats without printing credential values."""

import argparse
import re
import subprocess
from pathlib import Path

PATTERNS = {
    "private key block": re.compile(rb"-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----"),
    "GitHub token": re.compile(rb"(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{30,})"),
    "service token": re.compile(rb"(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{15,})"),
    "private key assignment": re.compile(
        rb"""(?i)(?:deployer[_-]?private[_-]?key|private[_-]?key)["']?\s*[:=]\s*["']?(?:0x)?[0-9a-f]{64}\b"""
    ),
    "RPC provider key": re.compile(
        rb"(?i)https?://[^\s/\"']*(?:infura\.io|alchemy\.com|alchemyapi\.io)/[^\s\"']*/[a-z0-9_-]{16,}"
    ),
    "URL credentials": re.compile(rb"https?://[^\s/@:\"']+:[^\s/@\"']+@"),
    "URL credential parameter": re.compile(
        rb"(?i)https?://[^\s\"']*[?&](?:api[_-]?key|access[_-]?token|token|secret)=[^\s&\"']+"
    ),
}


def findings(name: str, data: bytes) -> list[str]:
    results = []
    for label, pattern in PATTERNS.items():
        for match in pattern.finditer(data):
            line = data.count(b"\n", 0, match.start()) + 1
            results.append(f"{name}:{line} ({label})")
    return results


def git(*args: str) -> bytes:
    return subprocess.check_output(["git", *args])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--history", action="store_true", help="Also scan reachable Git blobs")
    args = parser.parse_args()
    paths = git("ls-files", "--cached", "--others", "--exclude-standard", "-z").split(b"\0")
    results = []
    for raw in paths:
        if raw:
            path = Path(raw.decode())
            if path.is_file():
                results.extend(findings(str(path), path.read_bytes()))
    if args.history:
        objects = git("rev-list", "--objects", "--all").splitlines()
        for entry in objects:
            oid, _, name = entry.partition(b" ")
            if git("cat-file", "-t", oid.decode()).strip() == b"blob":
                results.extend(findings(
                    f"history:{oid.decode()}:{name.decode(errors='replace')}",
                    git("cat-file", "blob", oid.decode()),
                ))
    if results:
        raise SystemExit("Potential credentials found:\n" + "\n".join(results))
    print("No matching credentials found")


if __name__ == "__main__":
    main()
