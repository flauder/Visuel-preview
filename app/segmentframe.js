/* Iframe de détourage : reçoit une image (ImageBitmap), renvoie un masque alpha (PNG en data URL) et la part de sujet. */
(function () {
  let seg = null;
  let ready = null;
  function init() {
    if (ready) return ready;
    seg = new window.SelfieSegmentation({ locateFile: f => `./vendor/mediapipe/${f}` });
    seg.setOptions({ modelSelection: 0, selfieMode: false });
    ready = seg.initialize();
    return ready;
  }
  window.addEventListener('message', async e => {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'segment') return;
    const { id, bitmap, width, height } = e.data;
    try {
      await init();
      const res = await new Promise((resolve, reject) => {
        seg.onResults(resolve);
        seg.send({ image: bitmap }).catch(reject);
      });
      const W = Math.min(640, width), H = Math.max(1, Math.round(W * height / width));
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingQuality = 'high';
      g.filter = 'blur(2px)'; // contour lissé (le modèle travaille en 256 px)
      g.drawImage(res.segmentationMask, 0, 0, W, H);
      g.filter = 'none';
      const d = g.getImageData(0, 0, W, H);
      let on = 0;
      for (let i = 0; i < d.data.length; i += 4) {
        const v = Math.max(d.data[i], d.data[i + 3] === 255 ? d.data[i] : d.data[i + 3]) / 255;
        const a = v <= 0.35 ? 0 : v >= 0.65 ? 1 : (v - 0.35) / 0.3; // bord net mais doux
        d.data[i] = d.data[i + 1] = d.data[i + 2] = 255;
        d.data[i + 3] = Math.round(a * 255);
        if (a > 0.5) on++;
      }
      g.putImageData(d, 0, 0);
      parent.postMessage({ type: 'segment-result', id, mask: c.toDataURL('image/png'), coverage: on / (W * H) }, location.origin);
    } catch (err) {
      parent.postMessage({ type: 'segment-result', id, error: String(err && err.message || err) }, location.origin);
    }
  });
  parent.postMessage({ type: 'segment-ready' }, location.origin);
})();
