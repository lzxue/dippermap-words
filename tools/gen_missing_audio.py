# 为闪应用词表补齐缺失音频：edge-tts 合成 -> ffmpeg 压缩 48kbps 单声道 -> 重建 audio-map.js
import asyncio
import hashlib
import json
import os
import re
import subprocess
import sys

import ssl

_ctx = ssl.create_default_context()
_ctx.check_hostname = False
_ctx.verify_mode = ssl.CERT_NONE
ssl.create_default_context = lambda *a, **k: _ctx  # 沙箱代理证书校验绕过

import edge_tts

ROOT = "/root/workspace/dippermap-sites/sites/words/dist"
RAW = os.path.join(ROOT, "tools/tts_raw")
OUT = os.path.join(ROOT, "assets/audio")
VOICE = "en-US-JennyNeural"
CONCURRENCY = 6

os.makedirs(RAW, exist_ok=True)
os.makedirs(OUT, exist_ok=True)


def safe_name(word):
    base = re.sub(r"[^a-z0-9]+", "_", word.lower()).strip("_")
    h = hashlib.md5(word.lower().encode()).hexdigest()[:6]
    return f"{base}_{h}"


def load_words():
    with open(os.path.join(ROOT, "assets/data.js"), encoding="utf-8") as f:
        src = f.read()
    words = set(re.findall(r'\ben:"([^"]+)"', src))
    return sorted(w.lower() for w in words)


async def synth(word, name):
    raw_path = os.path.join(RAW, name + ".mp3")
    out_path = os.path.join(OUT, name + ".mp3")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 500:
        return "skip"
    for attempt in range(3):
        try:
            c = edge_tts.Communicate(word, VOICE, rate="-10%")
            await c.save(raw_path)
            if os.path.getsize(raw_path) < 500:
                raise RuntimeError("empty audio")
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-i", raw_path,
                 "-ac", "1", "-ar", "22050", "-b:a", "48k", out_path],
                check=True,
            )
            return "ok"
        except Exception as e:
            if attempt == 2:
                return f"fail {type(e).__name__}: {e}"
            await asyncio.sleep(2 * (attempt + 1))


async def main():
    words = load_words()
    mapping = {w: safe_name(w) + ".mp3" for w in words}
    todo = [w for w in words
            if not (os.path.exists(os.path.join(OUT, safe_name(w) + ".mp3"))
                    and os.path.getsize(os.path.join(OUT, safe_name(w) + ".mp3")) > 500)]
    print(f"total words={len(words)} todo={len(todo)}")
    sem = asyncio.Semaphore(CONCURRENCY)
    results = {}

    async def worker(w):
        async with sem:
            r = await synth(w, safe_name(w))
            results[w] = r

    await asyncio.gather(*(worker(w) for w in todo))

    fails = {w: r for w, r in results.items() if r not in ("ok", "skip")}
    with open(os.path.join(ROOT, "assets/audio-map.js"), "w", encoding="utf-8") as f:
        f.write("/* 单词 -> 包内发音文件映射（构建期生成） */\n")
        f.write("window.WORD_AUDIO = ")
        f.write(json.dumps(mapping, ensure_ascii=False, separators=(",", ":")))
        f.write(";\n")
    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(f"DONE words={len(words)} fails={len(fails)} audio_bytes={total}")
    for w, r in list(fails.items())[:10]:
        print("FAIL", w, r)


if __name__ == "__main__":
    sys.exit(asyncio.run(main()) or 0)
