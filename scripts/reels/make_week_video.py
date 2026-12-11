"""Render the weekly forecast video and its shorts from week_data.py output.

    python scripts/reels/make_week_video.py scripts/reels/weeks/2026_53.data.json --stills <dir>   # check frames first
    python scripts/reels/make_week_video.py scripts/reels/weeks/2026_53.data.json                  # long 16:9 + every short 9:16
    python scripts/reels/make_week_video.py <data> --only long | --only shorts | --short <event id>
    python scripts/reels/make_week_video.py <data> --music track.mp3   # music bed, faded in and out

Output: reels/<week>/forecast_<week>.mp4 (1920x1080) and reels/<week>/short_<HOME>_<AWAY>.mp4 (1080x1920), 30 fps.
No voice by design (owner, 11 Dec 2026): music + on-screen text. Without --music the files are silent.
"""
import argparse
import functools
import http.server
import json
import os
import subprocess
import threading

import imageio_ffmpeg
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FPS = 30


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def encode(page, length, out, music):
    ff = imageio_ffmpeg.get_ffmpeg_exe()
    silent = out if not music else out.replace('.mp4', '.silent.mp4')
    enc = subprocess.Popen([ff, '-y', '-loglevel', 'error', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-r', str(FPS), '-i', '-',
                            '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p',
                            '-movflags', '+faststart', silent], stdin=subprocess.PIPE)
    frames = int(length * FPS)
    for n in range(frames):
        page.evaluate('s => renderAt(s)', n / FPS)
        enc.stdin.write(page.screenshot(type='jpeg', quality=92))
        if n % (FPS * 20) == 0:
            print(f'  {n / FPS:.0f}/{length:.0f} s', flush=True)
    enc.stdin.close()
    enc.wait()
    if music:
        fade = max(length - 3, 0)
        subprocess.run([ff, '-y', '-loglevel', 'error', '-i', silent, '-stream_loop', '-1', '-i', music,
                        '-filter_complex', f'[1:a]volume=0.8,afade=t=in:d=1.5,afade=t=out:st={fade:.2f}:d=3[a]',
                        '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', out], check=True)
        os.remove(silent)
    print(out, os.path.getsize(out) // 1024, 'KB', flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('data')
    ap.add_argument('--stills', help='write sample frames (every scene, mid-way and end) instead of video')
    ap.add_argument('--only', choices=['long', 'shorts'])
    ap.add_argument('--short', help='one short, by ESPN event id')
    ap.add_argument('--music')
    ap.add_argument('--outdir')
    args = ap.parse_args()
    with open(args.data, encoding='utf-8') as f:
        data = json.load(f)
    outdir = args.outdir or os.path.join(ROOT, 'reels', data['week_id'])
    jobs = []
    if args.short:
        jobs.append(('short', args.short))
    else:
        if args.only != 'shorts':
            jobs.append(('long', None))
        if args.only != 'long':
            jobs += [('short', e) for e in data.get('shorts', [])]

    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_address[1]}'
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        for mode, match in jobs:
            w, h = (1920, 1080) if mode == 'long' else (1080, 1920)
            page = browser.new_page(viewport={'width': w, 'height': h})
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.goto(f'{base}/scripts/reels/week_video.html')
            length = page.evaluate('([d, o]) => init(d, o)', [data, {'mode': mode, 'match': match}])
            missing = page.evaluate('() => ready()')
            if missing:
                raise SystemExit(f'images failed to load: {missing}')
            if errors:
                raise SystemExit(errors[0])
            if mode == 'long':
                name = f'forecast_{data["week_id"]}'
            else:
                m = next(x for x in data['matches'] if x['id'] == match)
                name = f'short_{m["home"]["abbr"]}_{m["away"]["abbr"]}'
            print(f'{name}: {length:.1f} s', flush=True)
            if args.stills:
                os.makedirs(args.stills, exist_ok=True)
                starts = page.evaluate('() => SCENES.map(s => [s.start, s.dur])')
                limit = 7 if mode == 'long' else len(starts)   # long: intro, table, first match, outro
                picks = starts[:limit] + ([starts[-1]] if mode == 'long' else [])
                for k, (st, du) in enumerate(picks):
                    for frac, tag in ((0.45, 'mid'), (0.85, 'end')):
                        page.evaluate('s => renderAt(s)', st + du * frac)
                        page.screenshot(path=os.path.join(args.stills, f'{name}_{k:02d}_{tag}.png'))
                page.evaluate('s => renderAt(s)', starts[3][0] if mode == 'long' else starts[1][0])
                page.screenshot(path=os.path.join(args.stills, f'{name}_wipe.png'))
            else:
                os.makedirs(outdir, exist_ok=True)
                encode(page, length, os.path.join(outdir, name + '.mp4'), args.music)
            if errors:
                print('page errors:', errors[:3])
            page.close()
        browser.close()
    server.shutdown()


if __name__ == '__main__':
    main()
