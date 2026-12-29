"""Turns the .jpg textures in assets/ into the .webp files the game loads.   python tools/pack-textures.py [names]   (needs Pillow)
Normal and surface maps are stored at half size: up close the difference does not show, and they are the heaviest files."""
import os, sys
from PIL import Image
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
MAPS = [('body_color', 2048, 84), ('body_normal', 1024, 92), ('body_orm', 1024, 84), ('body_wrinkle', 1024, 88), ('gear_color', 2048, 84), ('acid_color', 2048, 84), ('classic_color', 2048, 84), ('wet_color', 2048, 84), ('wet_normal', 1024, 92), ('wet_orm', 1024, 84), ('hair', 1024, 82), ('gear_normal', 1024, 92), ('gear_orm', 1024, 84), ('kite_color', 2048, 82), ('board_color', 1024, 86), ('skin_ana', 1024, 80), ('skin_leo', 1024, 80), ('skin_mara', 1024, 80), ('skin_tom', 1024, 80), ('hills_color', 2048, 74), ('hills_low', 512, 70), ('hills_normal', 768, 84), ('sand', 1024, 66), ('grass', 512, 66), ('wood', 512, 70), ('thatch', 512, 70), ('sky', 4096, 86), ('sky_light', 4096, 86), ('sky_storm', 4096, 86)]
for n, s, q in [m for m in MAPS if len(sys.argv) < 2 or m[0] in sys.argv[1:]]:
    im = Image.open(f'{A}/{n}.jpg').convert('RGB'); w, h = im.size
    if w != s: im = im.resize((s, h * s // w), Image.LANCZOS)
    im.save(f'{A}/{n}.webp', quality=q, method=6); print(n, os.path.getsize(f'{A}/{n}.jpg') // 1000, '->', os.path.getsize(f'{A}/{n}.webp') // 1000, 'KB')
