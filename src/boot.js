// First thing to run. A phone or tablet has no control bar, so it gets a short explanation instead of a big download.
const phone = matchMedia('(hover:none) and (pointer:coarse)').matches && !(navigator.getGamepads?.() || []).some?.(Boolean);
if (!phone) import('./main.js').catch(e => { const p = document.getElementById('err'); p.textContent = 'The game could not start: ' + (e?.message || e); p.classList.add('on'); });
else {
  document.body.classList.add('phone'); const b = document.getElementById('bCopy'), url = location.href.split('#')[0];
  b.onclick = async () => { try { if (navigator.share) await navigator.share({ title: 'Levante', url }); else { await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; } } catch (e) { if (e?.name !== 'AbortError') b.textContent = url; } }; if (navigator.share) b.textContent = 'Send it to your computer';
}
