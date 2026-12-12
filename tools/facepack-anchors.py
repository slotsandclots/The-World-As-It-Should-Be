#!/usr/bin/env python3
"""
Measures where the features sit on every painted head of the face pack, so the game can line parts up:
writes <heads dir>/anchors.json, which tools/build-facepack-heads.js packs into js/facepack-heads.js.

For each head (270 x 360 RGBA .webp) it records, in pixels of that frame:
  eL, eR   the centres of the near and far iris        nose   the tip of the nose
  mouth    the middle of the lips                       chin   the bottom of the chin
  jawL, jawR  the corners of the jaw                    sideL, sideR  the sides of the face at the eyes
  brow     the top of the forehead                      crown  the top of the bald skull (y)
  headL, headR  the widest reach of the skull above the eyes (x)
  collar   the top of the painted grey top at the throat   shL, shR  the reach of the shoulders (x)

A development tool only (the game never runs it). Needs: pip install mediapipe pillow numpy, and the
face_landmarker.task model file from Google's MediaPipe models, given with --model.

Usage: python3 tools/facepack-anchors.py --model face_landmarker.task [heads dir]
"""
import json, pathlib, sys
import numpy as np
from PIL import Image

W, H = 270, 360


def main():
    args = sys.argv[1:]
    model = None
    if '--model' in args:
        i = args.index('--model'); model = args[i + 1]; del args[i:i + 2]
    root = pathlib.Path(args[0] if args else pathlib.Path(__file__).resolve().parent.parent / 'assets/portraits/historical/heads')
    import mediapipe as mp
    from mediapipe.tasks import python as mpp
    from mediapipe.tasks.python import vision
    fm = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
        base_options=mpp.BaseOptions(model_asset_path=model), num_faces=1, min_face_detection_confidence=0.2))
    out = {}
    for f in sorted(root.glob('*.webp')):
        im = Image.open(f).convert('RGBA').resize((W, H), Image.LANCZOS)
        a = np.array(im)
        bg = Image.new('RGBA', im.size, (120, 120, 130, 255)); bg.alpha_composite(im)
        big = bg.convert('RGB').resize((W * 4, H * 4), Image.LANCZOS)
        r = fm.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(np.array(big))))
        if not r.face_landmarks:
            print('no face found in', f.name, file=sys.stderr); continue
        L = r.face_landmarks[0]
        pt = lambda i: [round(L[i].x * W, 1), round(L[i].y * H, 1)]
        lum = a[:, :, :3].astype(float).mean(axis=2)

        def iris(i):
            # the landmark, pulled to the darkest spot (the pupil) within a few pixels of it
            x0, y0 = L[i].x * W, L[i].y * H
            best = None
            for yy in range(int(y0) - 4, int(y0) + 5):
                for xx in range(int(x0) - 5, int(x0) + 6):
                    s = lum[yy - 1:yy + 2, xx - 1:xx + 2].mean() + 1.5 * np.hypot(xx - x0, yy - y0)
                    if best is None or s < best[0]: best = (s, xx, yy)
            return [round((best[1] + x0) / 2, 1), round((best[2] + y0) / 2, 1)]

        eL, eR = iris(468), iris(473)
        if eL[0] > eR[0]: eL, eR = eR, eL
        eyeY = int((eL[1] + eR[1]) / 2)
        solid = a[:, :, 3] > 128
        rows = np.where(solid.any(axis=1))[0]
        crown = int(rows[0])
        cols = np.where(solid[crown:eyeY].any(axis=0))[0]
        m13, m14 = pt(13), pt(14)
        # the painted grey top: dark, colourless pixels below the chin
        rgb = a[:, :, :3].astype(int)
        top = solid & ((rgb.max(axis=2) - rgb.min(axis=2)) < 14) & (rgb.sum(axis=2) < 300)
        top[:int(L[152].y * H) + 3] = False
        tcol = np.where(top[H - 110:].sum(axis=0) >= 8)[0]
        # the collar: the first row under the chin where the top fills the throat
        cx = L[152].x * W - 6
        band = top[:, int(cx) - 14:int(cx) + 14]
        trow = np.where(band.mean(axis=1) > 0.6)[0]
        cy = int(trow[0]) if len(trow) else H - 1
        out[f.stem] = {
            'eL': eL, 'eR': eR, 'nose': pt(1), 'mouth': [round((m13[0] + m14[0]) / 2, 1), round((m13[1] + m14[1]) / 2, 1)],
            'chin': pt(152), 'jawL': pt(172), 'jawR': pt(397), 'sideL': pt(234), 'sideR': pt(454), 'brow': pt(10),
            'crown': crown, 'headL': int(cols[0]), 'headR': int(cols[-1]),
            'collar': [round(cx, 1), cy], 'shL': int(tcol[0]) if len(tcol) else 0, 'shR': int(tcol[-1]) if len(tcol) else W - 1,
        }
        print(f.stem, out[f.stem]['eL'], out[f.stem]['eR'], out[f.stem]['nose'], out[f.stem]['mouth'], out[f.stem]['chin'], crown)
    (root / 'anchors.json').write_text(json.dumps(out, indent=0, separators=(',', ':')).replace('\n', '').replace('},', '},\n') + '\n')
    print('wrote', root / 'anchors.json', len(out), 'heads')


if __name__ == '__main__':
    main()
