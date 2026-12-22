# GameRPG

「아스테리아」 챕터 1: 오스윈 남작령. 브라우저에서 하는 탑다운 액션 RPG.

- 세계관: [WORLD.md](WORLD.md)
- 기획: [SPEC.md](SPEC.md)
- 그림과 소리 출처: [CREDITS.md](CREDITS.md)

지금은 기획과 A단계 에셋(린데, 보리목)까지 있고 게임 코드는 아직 없다.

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
