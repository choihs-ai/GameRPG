# GameRPG

「아스테리아」 챕터 1: 오스윈 남작령. 브라우저에서 하는 탑다운 액션 RPG.

- 세계관: [WORLD.md](WORLD.md)
- 기획: [SPEC.md](SPEC.md)
- 그림과 소리 출처: [CREDITS.md](CREDITS.md)

지금은 린데 마을에서 걷기, 구르기, 3타, 차지, 허수아비, 하수도 쥐까지 된다. 어디까지 만들었는지는 SPEC.md 21장에 있다.

## 실행

```
npm ci
npm run dev      # 개발 서버
npm test         # 규칙 테스트
npm run build    # dist: 웹에 올리는 판
npm run build:one  # dist-one/asteria.html: 파일 하나로 열리는 판
```

아이패드는 왼쪽을 끌어 걷고 오른쪽 버튼으로 구르고 친다. 키보드는 WASD 이동, J 공격, K 구르기, E 대화, C 상태창이다.

`src/sim`은 브라우저 없이 도는 규칙이고 초당 60번 움직인다. `src/view`, `src/ui`, `src/audio`는 규칙이 내보낸 사건을 받아 그리고 들려준다. 지도와 대사는 `src/content`에 있다.

## 에셋 다시 만들기

```
pip install -r tools/assets/requirements.txt   # ffmpeg 도 필요하다
python3 tools/assets/packs.py      # 원본 내려받기
python3 tools/assets/lpc.py        # 캐릭터, 무기
python3 tools/assets/monsters.py
python3 tools/assets/tiles.py
python3 tools/assets/sounds.py
python3 tools/assets/credits.py
python3 tools/assets/check.py      # 검사
```
