"""opengameart 묶음을 .cache/oga 에 받는다. 목록과 해시는 sources.json 에 있다.

    python3 tools/assets/packs.py          받기와 해시 확인
    python3 tools/assets/packs.py --pin    새로 추가한 파일의 해시 기록
"""
import hashlib
import json
import subprocess
import sys
import urllib.parse
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import py7zr

ROOT = Path(__file__).resolve().parents[2]
SOURCES = Path(__file__).resolve().parent / "sources.json"
CACHE = ROOT / ".cache" / "oga"
OUT = ROOT / "public" / "assets"
BASE = "https://opengameart.org/sites/default/files/"


def load():
    return json.loads(SOURCES.read_text())


def download(job):
    pack, name, want, pin = job
    folder = CACHE / pack
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / name
    if not path.exists():
        subprocess.run(["curl", "-fsSL", "--retry", "3", "--max-time", "300", "-o", str(path),
                        BASE + urllib.parse.quote(name)], check=True)
    got = hashlib.sha256(path.read_bytes()).hexdigest()
    if got != want and not (pin and not want):
        raise SystemExit(f"{pack}/{name}: 해시가 다르다. 받은 값 {got}")
    if path.suffix in (".zip", ".7z") and not (folder / "x").exists():
        # 압축 안의 경로가 폴더 밖을 가리키면 두 라이브러리 모두 풀지 않는다
        opener = zipfile.ZipFile if path.suffix == ".zip" else py7zr.SevenZipFile
        with opener(path) as z:
            z.extractall(folder / "x")
    return pack, name, got


def fetch_all(pin=False):
    data = load()
    jobs = [(p["id"], n, h, pin) for p in data for n, h in p["files"].items()]
    with ThreadPoolExecutor(8) as pool:
        got = list(pool.map(download, jobs))
    if pin:
        for p in data:
            for pack, name, h in got:
                if pack == p["id"]:
                    p["files"][name] = h
        SOURCES.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n")
    return len(got)


def fetch(pack, inner):
    """묶음 안의 파일 경로. 압축이 한 겹 더 들어가 있으면 그 폴더까지 찾는다."""
    folder = CACHE / pack
    if (folder / inner).exists():
        return folder / inner
    hits = [p for p in folder.glob("x/**/" + Path(inner).name) if str(p).endswith("/" + inner) and "__MACOSX" not in p.parts]
    if len(hits) != 1:
        raise SystemExit(f"{pack}: {inner} 를 찾지 못했다 ({len(hits)}개)")
    return hits[0]


if __name__ == "__main__":
    print("받은 파일", fetch_all("--pin" in sys.argv))
