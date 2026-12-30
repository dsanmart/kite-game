"""Records every line in src/lines.js with a free voice model (Kokoro, Apache 2.0) and packs each person into one file.
   python tools/voices.py <model dir> <work dir> [who ...]     needs kokoro-onnx, soundfile, numpy, scipy, ffmpeg and node"""
import sys, os, json, re, subprocess, numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt
from kokoro_onnx import Kokoro
HERE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..')); MODEL, WORK = sys.argv[1], sys.argv[2]; K = Kokoro(f'{MODEL}/kokoro-v1.0.fp16.onnx', f'{MODEL}/voices-v1.0.bin'); SR = 24000; GAP = .12
LINES = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', f"""import * as L from '{HERE}/src/lines.js'; import {{ GOALS }} from '{HERE}/src/goals.js'; console.log(JSON.stringify(Object.fromEntries([['folk', L.flat(L.FOLK).concat(GOALS.map(g => g[2] + '.'))], ['keeper', L.flat(L.KEEPER)], ['rider', L.flat(L.RIDER)], ...Object.keys(L.LOCAL).flatMap(k => [['at_' + k, L.LOCAL[k]], ['keep_' + k, L.flat(L.keeperOf(k))]])].map(([n, a]) => [n, [...new Set(a)].map(t => [L.key(t), t])]))))"""]))
# who sounds like what: voices mixed by weight, how fast, and how Spanish
CAST = {
    'paco': ('keeper', {'em_alex': .72, 'am_michael': .28}, .98, 1), 'rider': ('rider', {'am_puck': .7, 'am_fenrir': .3}, 1.06, 0),
    'ana': ('folk', {'ef_dora': .6, 'af_bella': .4}, 1.06, .6), 'mara': ('folk', {'af_heart': .55, 'bf_emma': .45}, 1.03, 0), 'leo': ('folk', {'am_puck': .55, 'am_liam': .45}, 1.05, 0), 'tom': ('folk', {'bm_george': .6, 'am_santa': .4}, .95, 0),
    'brahim': ('keep_dakhla', {'am_onyx': .6, 'im_nicola': .4}, .97, .6), 'sipho': ('keep_capetown', {'bm_fable': .5, 'am_fenrir': .5}, 1.0, 0), 'jeanmarc': ('keep_lemorne', {'bm_lewis': .55, 'im_nicola': .45}, 1.0, 0), 'walt': ('keep_hoodriver', {'am_echo': .5, 'am_santa': .5}, .93, 0) }
# what the people on the beach say only there: a small file each
for s in ('dakhla', 'capetown', 'lemorne', 'hoodriver'):
    for n in ('ana', 'mara', 'leo', 'tom'): CAST[f'{n}_{s}'] = (f'at_{s}', *CAST[n][1:])
# Spanish words are said in Spanish, whoever says them
ES = {'Hola': 'ˈola', 'Buenas': 'bwˈenas', 'amigo': 'amˈiɣo', 'Suerte': 'swˈeɾte', 'Hasta luego': 'ˈasta lwˈeɣo', 'Hecho': 'ˈetʃo', 'Eso es': 'ˈeso ˈes', 'Vamos': 'bˈamos', 'Levante': 'leβˈante',
    'Salam': 'salˈaːm', 'Labas': 'labˈɛs', 'Bslama': 'bslˈaːma', 'Howzit': 'hˈaʊzɪt', 'Lekker': 'lˈɛkə', 'Bonzour': 'bɔ̃zˈuː'}
SHOUT = {'Woohoo!': 'wuːhˈuː!', 'Oof.': 'ˈuːf.', 'Ow, ow, ow.': 'ˈaʊ, ˈaʊ, ˈaʊ.', 'Ha! Yes!': 'hˈɑː! jˈɛs!', 'Whoa!': 'wˈoʊ!'}
SOFT = [('ɹ', 'ɾ'), ('ɚ', 'eɾ'), ('ɝ', 'eɾ'), ('ɜː', 'eɾ'), ('æ', 'a'), ('ɐ', 'a')]; FULL = [('ɪ', 'i'), ('z', 's'), ('ð', 'd'), ('oʊ', 'o')]
def phon(t, accent):
    if t in SHOUT: return SHOUT[t]
    t = t.replace('’', "'"); parts = re.split('(' + '|'.join(ES) + ')', t); o = []
    for p in parts:
        if p in ES: o.append(ES[p]); continue
        if not p.strip(): o.append(p); continue
        lead, tail = re.match(r'^[\s!,.?]*', p)[0], re.search(r'[\s]*$', p)[0]; core = p[len(lead):].rstrip(); q = K.tokenizer.phonemize(core, 'en-us') if core else ''
        for a, b in (SOFT if accent else []) + (FULL if accent >= 1 else []): q = q.replace(a, b)
        o.append(lead + q + tail)
    return ''.join(o)
def trim(a):
    n = 240; e = np.array([np.sqrt((a[i:i + n] ** 2).mean()) for i in range(0, len(a) - n, n)]); on = np.nonzero(e > .03 * max(e.max(), 1e-6) + .0008)[0]; g = np.nonzero(np.diff(on) > 11)[0]
    if len(g) and len(on) - g[-1] - 1 < 22 and e[on[g[-1] + 1:]].max() < .45 * e.max(): on = on[:g[-1] + 1]                      # a stray sound after the last word
    s, t = max(0, on[0] * n - 480), min(len(a), (on[-1] + 1) * n + 1200); a = a[s:t].copy(); f = min(240, len(a) // 4); a[:f] *= np.linspace(0, 1, f); a[-1200:] *= np.linspace(1, 0, 1200); return a
hp = butter(2, 85, 'hp', fs=SR, output='sos'); pres = butter(1, [2200, 5200], 'bp', fs=SR, output='sos')
def master(a):                                                                             # the same loudness for all, a little more bite, no peaks over -1.5 dB
    a = sosfiltfilt(hp, a); a = a + .28 * sosfiltfilt(pres, a); e = np.sqrt((a[np.abs(a) > .02 * np.abs(a).max()] ** 2).mean()); a = a * (.115 / e); return np.tanh(a / .84 * 1.05) * .80
if __name__ == '__main__':
    M = {}; mf = f'{HERE}/assets/voice.json'; M = json.load(open(mf)) if os.path.exists(mf) else {}; os.makedirs(WORK, exist_ok=True)
    for who in sys.argv[3:] or CAST:
        what, mix, speed, accent = CAST[who]; style = sum(K.get_voice_style(v) * w for v, w in mix.items()); at = GAP; out = [np.zeros(int(GAP * SR))]; m = {}
        for k, t in LINES[what]:
            v = speed * (.93 if len(t) < 14 and what != 'rider' else 1); a, sr = K.create(phon(t, accent), voice=style, speed=v, is_phonemes=True); assert sr == SR; a = master(trim(a.astype(np.float64))); d = len(a) / SR; m[k] = [round(at, 3), round(d, 3)]; sf.write(f'{WORK}/{who}_{k}.wav', a, SR); out += [a, np.zeros(int(GAP * SR))]; at += d + GAP
        sf.write(f'{WORK}/{who}.wav', np.concatenate(out), SR); subprocess.check_call(['ffmpeg', '-v', 'error', '-y', '-i', f'{WORK}/{who}.wav', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '48k', f'{HERE}/assets/voice_{who}.mp3']); M[who] = m; print(who, len(m), 'lines', round(at, 1), 's', os.path.getsize(f'{HERE}/assets/voice_{who}.mp3') // 1024, 'KB', flush=True)
    json.dump(M, open(mf, 'w'), separators=(',', ':'))
