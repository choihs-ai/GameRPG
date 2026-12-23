"""출처 목록을 CREDITS.md 와 게임 안 「만든 사람들」 화면용 credits.json 으로 만든다.

    python3 tools/assets/credits.py
"""
import json
import shutil

from packs import OUT, ROOT

CHANGES = {
    "ground.png, town.png, field.png": "필요한 칸만 골라 다시 배열. 건물은 벽, 지붕, 문을 조립. 대장간은 화덕, 모루, 연장을 모아 배치. 보리목 풀색을 연두로 교체. 허수아비 색과 부서진 모습 추가",
    "chars, weapons": "생성기 원본 조각을 색 바꿔 겹침. 빈 동작은 비슷한 프레임의 옷으로 채움. 구르기 6장 추가. 목검은 쇠 색을 나무색으로 바꾸고 궤적을 밝힘",
    "sewer_rat, field_rat, rat_king": "색 교체, 뒤집힌 죽음 프레임 추가. 쥐왕은 몸을 불리고 왕관을 그린 뒤 2배 확대",
    "horned_rabbit": "색 교체, 뿔과 죽는 동작 추가",
    "stray_dog": "색 교체",
    "black_boar": "검은 갈기를 칠하고 2배 확대",
    "icons": "쓰는 것만 골라 한 장으로 모음. 칼은 휘두를 때의 색에 맞춰 물들임",
    "src/ui/frame": "금테와 금 단추를 떼어 아홉 조각으로 나누고 4배로 키움. 나머지 테두리는 같은 색으로 새로 그림",
    "sounds": "앞뒤 자르기, 음량 맞추기, 일부는 겹쳐서 합성",
    "music": "되풀이되게 끝과 처음을 이어 붙임, 음량 맞추기",
}


def main():
    packs = json.loads((ROOT / "tools" / "assets" / "sources.json").read_text())
    lpc = json.loads((OUT / "lpc_credits.json").read_text())
    folder = OUT / "credits"
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    for p in packs:  # 묶음에 들어 있던 원작자 명단은 원문 그대로 같이 싣는다
        for f in sorted((ROOT / ".cache" / "oga" / p["id"]).rglob("CREDITS*.txt")):
            if "colonial" not in f.name and "__MACOSX" not in f.parts:
                shutil.copy(f, folder / f.name)
                p["detail"] = f"credits/{f.name}"

    music = [p for p in packs if p["id"].startswith("mus_")]
    sound = [p for p in packs if p["id"].startswith(("sfx_", "amb_"))]
    art = [p for p in packs if p not in music and p not in sound]
    names = {}
    for c in lpc:
        for a in c["authors"]:
            for one in a.replace("walk and down by ", "").split("; "):
                names.setdefault(one.lower(), one)
    names = [names[k] for k in sorted(names)]
    if any("?" in n for n in names):
        raise SystemExit("작가를 모르는 조각이 있다. 다른 조각으로 바꾼다")
    out = ["# 출처", "",
           "이 게임의 그림은 대부분 Liberated Pixel Cup(LPC) 양식으로 여러 사람이 그려 공개한 것이다.",
           "원본을 고쳐 만든 그림(`public/assets` 아래 chars, weapons, monsters, tiles)은 CC BY-SA 4.0으로 공개한다.",
           "CC BY-SA 4.0 전문: https://creativecommons.org/licenses/by-sa/4.0/", "",
           "## 지형, 건물, 몬스터", "", "| 자료 | 만든 사람 | 라이선스 |", "|---|---|---|"]
    for p in art:
        more = f" ([원작 명단](public/assets/{p['detail']}))" if "detail" in p else ""
        out.append(f"| [{p['title'].replace('[', '(').replace(']', ')')}]({p['url']}){more} | {p['authors']} | {p['license']} |")
    out += ["", "## 캐릭터와 무기", "",
            "[Universal LPC Spritesheet Character Generator](https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator)의 조각으로 만들었다.",
            f"조각 {len(lpc)}개의 파일별 작가, 라이선스, 원본 주소는 `public/assets/lpc_credits.json`에 있다.", "", ", ".join(names), "",
            "## 음악과 소리", "", "모두 CC0라 표기 의무는 없지만 고마움을 적는다.", "", "| 자료 | 만든 사람 |", "|---|---|"]
    out += [f"| [{p['title']}]({p['url']}) | {p['authors']} |" for p in music + sound]
    out += ["", "## 글꼴", "", "[Galmuri11](https://github.com/quiple/galmuri), Lee Minseo. SIL Open Font License 1.1"]
    out += ["", "## 고친 내용", "", "| 파일 | 고친 것 |", "|---|---|", *(f"| {k} | {v} |" for k, v in CHANGES.items()), ""]
    (ROOT / "CREDITS.md").write_text("\n".join(out))
    keep = ("title", "url", "authors", "license", "detail")
    (OUT / "credits.json").write_text(json.dumps(
        {"art": [{k: p[k] for k in keep if k in p} for p in art], "music": [{k: p[k] for k in keep if k in p} for p in music],
         "sound": [{k: p[k] for k in keep if k in p} for p in sound], "lpc": names},
        ensure_ascii=False, indent=1) + "\n")
    print("그림 묶음", len(art), "음악 묶음", len(music), "소리 묶음", len(sound), "LPC 작가", len(names), "명단 원문", len(list(folder.iterdir())))


if __name__ == "__main__":
    main()
