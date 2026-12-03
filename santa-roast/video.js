// Santa Roast: turns a finished voicemail into a 1080x1920 share video (TikTok, Reels, Stories, Shorts).
// Draws every frame on a canvas and records it with the voicemail audio, in real time, in the browser.
// makeRoastVideo(v, mp3Blob, onProgress) -> Promise<{ blob, ext }>
(function () {
  const W = 1080, H = 1920, AFTER = 2.9;            // seconds of verdict + end card after the voice stops
  const C = { night: "#0f1a2e", night2: "#1b2a45", cream: "#f0e6d2", ivory: "#f6efe0", brass: "#d4a24c",
    red: "#c71f24", pen: "#2a2420", led: "#ff4a3d", lcd: "#8ef08a" };
  const SERIF = '"New York", Georgia, "Times New Roman", serif';
  const SANS = '-apple-system, system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  const MONO = 'ui-monospace, Menlo, "Roboto Mono", monospace';

  // A fixed starfield, so every video looks the same frame to frame.
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const STARS = Array.from({ length: 110 }, () => ({ x: rnd() * W, y: rnd() * H, r: 1 + rnd() * 2.6, p: rnd() * 6.28, s: 0.6 + rnd() * 1.8 }));

  function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
  function fit(g, text, font, size, maxW) { let s = size; do { g.font = font.replace("%", s + "px"); } while (g.measureText(text).width > maxW && (s -= 2) > 20); return s; }
  function spaced(g, text, x, y, em) {               // letter-spaced text, centered on x
    if ("letterSpacing" in g) { g.letterSpacing = em + "px"; g.fillText(text, x + em / 2, y); g.letterSpacing = "0px"; return; }
    g.fillText(text.split("").join(" "), x, y);
  }

  // Caption chunks: short, punchy, broken at sentence ends, like the captions people add by hand.
  function chunk(words) {
    const out = []; let cur = [];
    words.forEach((w, i) => {
      cur.push(w);
      const end = /[.!?…]["”]?$/.test(w.w), comma = /[,;:—]$/.test(w.w);
      if (cur.length >= 6 || (end && cur.length >= 2) || (comma && cur.length >= 4) || i === words.length - 1) { out.push(cur); cur = []; }
    });
    return out.map((c) => ({ words: c, s: c[0].s, e: c[c.length - 1].e }));
  }

  const MX = W / 2 - 430, MY = 480, MW = 860, MH = 538;            // the answering machine's box
  const DX = MX + 60, DY = MY + 205, DW = MW - 120, DH = 180, RR = 64;
  // Everything that never moves (sky gradient + machine body), drawn once per video.
  function background() {
    const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, C.night2); gr.addColorStop(1, C.night);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const x = MX, y = MY, w = MW, h = MH;
    g.save(); g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = 70; g.shadowOffsetY = 34;
    const body = g.createLinearGradient(0, y, 0, y + h); body.addColorStop(0, C.ivory); body.addColorStop(1, "#e2d6bd");
    rr(g, x, y, w, h, 58); g.fillStyle = body; g.fill(); g.restore();
    g.save(); rr(g, x, y, w, h, 58); g.clip(); g.fillStyle = "#cbbd9f"; g.fillRect(x, y + h - 16, w, 16); g.restore();
    rr(g, x + 60, y + 54, 150, 104, 18); g.fillStyle = "#22301f"; g.fill();
    g.fillStyle = C.lcd; g.font = `700 76px ${MONO}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("01", x + 135, y + 108);
    g.fillStyle = C.pen; g.font = `800 34px ${SANS}`; g.textAlign = "left";
    if ("letterSpacing" in g) g.letterSpacing = "4px";
    g.fillText("NORTH POLE", x + 250, y + 88); g.fillText("HOTLINE", x + 250, y + 130);
    if ("letterSpacing" in g) g.letterSpacing = "0px";
    rr(g, DX, DY, DW, DH, 32); g.fillStyle = C.pen; g.fill();
    g.strokeStyle = "#5a3a2a"; g.lineWidth = 9; g.beginPath(); g.moveTo(DX + DW * 0.29, DY + DH / 2 + RR - 4); g.lineTo(DX + DW * 0.71, DY + DH / 2 + RR - 4); g.stroke();
    g.fillStyle = "#a39579";
    for (let i = 0; i < 14; i++) { rr(g, W / 2 - 14 * 13 + i * 26, y + h - 108, 12, 62, 6); g.fill(); }
    return c;
  }
  const FREE_STARS = STARS.filter((s) => !(s.x > MX - 40 && s.x < MX + MW + 40 && s.y > MY - 40 && s.y < MY + MH + 70));
  function sky(g, t, bg) {
    g.drawImage(bg, 0, 0); g.fillStyle = "#fff";
    FREE_STARS.forEach((s) => { g.globalAlpha = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(t * s.s + s.p));
      g.beginPath(); g.arc(s.x, s.y, s.r, 0, 6.283); g.fill(); });
    g.globalAlpha = 1;
  }
  function machine(g, t, playing) {          // the moving parts: light + reels
    const on = !playing || (t % 1) < 0.5;
    g.save(); g.shadowColor = C.led; g.shadowBlur = on ? 34 : 0; g.globalAlpha = on ? 1 : 0.3;
    g.fillStyle = C.led; g.beginPath(); g.arc(MX + MW - 90, MY + 102, 26, 0, 6.283); g.fill(); g.restore();
    const ang = playing ? (t / 2.4) * 6.283 : 0;
    [DX + DW * 0.29, DX + DW * 0.71].forEach((rx) => {
      const ry = DY + DH / 2;
      g.fillStyle = C.ivory; g.beginPath(); g.arc(rx, ry, RR, 0, 6.283); g.fill();
      g.save(); g.translate(rx, ry); g.rotate(ang); g.fillStyle = C.pen;
      for (let k = 0; k < 3; k++) { g.rotate(2.094); rr(g, -7, -RR * 0.78, 14, RR * 0.78, 6); g.fill(); }
      g.beginPath(); g.arc(0, 0, 12, 0, 6.283); g.fill(); g.restore();
    });
  }

  function captions(g, ch, t, cy) {
    const c = ch.find((k) => t < k.e + 0.12) || ch[ch.length - 1]; if (!c) return;
    const size = 82; g.font = `900 ${size}px ${SANS}`; g.textAlign = "left"; g.textBaseline = "alphabetic";
    const space = g.measureText(" ").width, maxW = 940, lines = [[]]; let lw = 0;
    c.words.forEach((w) => { const ww = g.measureText(w.w).width;
      if (lw && lw + space + ww > maxW) { lines.push([]); lw = 0; }
      lines[lines.length - 1].push({ ...w, ww }); lw += (lw ? space : 0) + ww; });
    const lh = size * 1.18, y0 = cy - ((lines.length - 1) * lh) / 2 + size * 0.35;
    // pop in when a new chunk starts
    const pop = Math.min(1, (t - c.s + 0.12) / 0.14), sc = 0.9 + 0.1 * pop;
    g.save(); g.translate(W / 2, cy); g.scale(sc, sc); g.translate(-W / 2, -cy);
    lines.forEach((ln, i) => {
      const total = ln.reduce((a, w) => a + w.ww, 0) + space * (ln.length - 1); let x = W / 2 - total / 2; const y = y0 + i * lh;
      ln.forEach((w) => {
        const now = t >= w.s && t <= w.e + 0.05, said = t > w.e;
        g.lineJoin = "round"; g.lineWidth = 16; g.strokeStyle = "rgba(8,12,22,.85)"; g.strokeText(w.w, x, y);
        g.fillStyle = now ? C.brass : said ? "#fff" : "rgba(255,255,255,.55)"; g.fillText(w.w, x, y);
        x += w.ww + space;
      });
    });
    g.restore();
  }

  function stamp(g, text, cx, cy, k) {
    if (k <= 0) return;
    const s = 1.9 - 0.9 * k * k;
    g.save(); g.translate(cx, cy); g.rotate(-0.14); g.scale(s, s);
    g.font = `900 104px ${SANS}`; g.textAlign = "center"; g.textBaseline = "middle";
    if ("letterSpacing" in g) g.letterSpacing = "8px";
    const tw = g.measureText(text).width + 70;
    rr(g, -tw / 2, -78, tw, 156, 22); g.fillStyle = "rgba(255,255,255,.06)"; g.fill();
    g.lineWidth = 14; g.strokeStyle = C.red; g.stroke();
    g.fillStyle = C.red; g.fillText(text, 4, 6);
    if ("letterSpacing" in g) g.letterSpacing = "0px";
    g.restore();
  }

  function frame(g, v, ch, t, dur, bg) {
    const e = t - dur, playing = t < dur;
    const slamAt = 0.45, slam = 0.12, k = e < slamAt ? 0 : Math.min(1, (e - slamAt) / slam);
    const d = e - slamAt - slam, shake = d > 0 && d < 0.28 ? Math.sin(d * 90) * 16 * (1 - d / 0.28) : 0;
    g.save(); g.translate(0, shake);
    g.fillStyle = C.night; g.fillRect(0, -20, W, H + 40); sky(g, t, bg);
    g.textAlign = "center"; g.textBaseline = "middle";
    // the hook, readable with the sound off
    const pill = playing ? "1 NEW MESSAGE" : "END OF MESSAGE";
    g.font = `700 40px ${MONO}`; const pw = g.measureText(pill).width + 110;
    rr(g, W / 2 - pw / 2, 150, pw, 76, 16); g.fillStyle = "#0d1410"; g.fill(); g.lineWidth = 3; g.strokeStyle = "rgba(142,240,138,.3)"; g.stroke();
    g.fillStyle = C.lcd; spaced(g, pill, W / 2, 190, 6);
    const hook = `Santa left ${v.name} a voicemail`;
    fit(g, hook, `italic 700 % ${SERIF}`, 74, 960); g.fillStyle = C.cream; g.fillText(hook, W / 2, 312);
    if (v.title) { fit(g, `“${v.title}”`, `700 % ${SANS}`, 42, 940); g.fillStyle = C.brass; g.fillText(`“${v.title}”`, W / 2, 392); }
    machine(g, t, playing);
    // captions, then the verdict
    if (playing) captions(g, ch, t, 1290);
    else {
      g.globalAlpha = Math.min(1, e / 0.25); g.fillStyle = C.cream;
      fit(g, `Santa's verdict for ${v.name}`, `italic 600 % ${SERIF}`, 60, 940); g.fillText(`Santa's verdict for ${v.name}`, W / 2, 1180);
      g.globalAlpha = 1; stamp(g, v.verdict || "NAUGHTY", W / 2, 1360, k);
    }
    // the way back to us
    const cta = Math.max(0, Math.min(1, (e - 1.2) / 0.3));
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "rgba(240,230,210,.8)"; g.font = `800 32px ${SANS}`; spaced(g, "SANTA ROAST", W / 2, 1650, 8);
    g.font = `700 ${40 + 6 * cta}px ${SANS}`; g.fillStyle = cta > 0 ? C.brass : "rgba(240,230,210,.8)";
    g.fillText(cta > 0 ? "Get your own: apps.skillecta.com/santa-roast" : "apps.skillecta.com/santa-roast", W / 2, 1716);
    g.restore();
  }

  function pickType() {
    const types = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4",
      "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
    return types.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || "";
  }

  window.__roastBench = (v, n = 60) => { const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"), bg = background(), ch = chunk(v.words || []);
    const t0 = performance.now(); for (let i = 0; i < n; i++) frame(g, v, ch, i / 30 + 3, 30, bg); return (performance.now() - t0) / n; };

  window.canMakeRoastVideo = () => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream && (window.AudioContext || window.webkitAudioContext) && pickType());

  // Call straight from a tap: the audio engine has to start inside the tap on iPhone.
  window.makeRoastVideo = async function (v, mp3, onProgress) {
    const ac = new (window.AudioContext || window.webkitAudioContext)(); ac.resume();
    const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
    const g = canvas.getContext("2d");
    try { await document.fonts.ready; } catch {}
    const buf = await new Promise((ok, bad) => { const p = ac.decodeAudioData(mp3.slice(0), ok, bad); if (p && p.then) p.then(ok, bad); });
    const dur = buf.duration, total = dur + AFTER, ch = chunk(v.words || []), bg = background();
    const dest = ac.createMediaStreamDestination();
    const src = ac.createBufferSource(); src.buffer = buf; src.connect(dest);   // to the recording only, not the speakers
    frame(g, v, ch, 0, dur, bg);
    const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const type = pickType();
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 128_000 });
    const parts = []; rec.ondataavailable = (ev) => ev.data && ev.data.size && parts.push(ev.data);
    const done = new Promise((ok) => (rec.onstop = ok));
    rec.start(1000);
    const t0 = ac.currentTime + 0.2; src.start(t0);
    await new Promise((ok) => {
      const tick = () => {
        const t = Math.max(0, ac.currentTime - t0);
        frame(g, v, ch, Math.min(t, total), dur, bg); onProgress && onProgress(Math.min(1, t / total));
        if (t >= total) return ok();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    rec.stop(); await done; stream.getTracks().forEach((t) => t.stop()); ac.close();
    const mime = (rec.mimeType || type).split(";")[0] || "video/mp4";
    return { blob: new Blob(parts, { type: mime }), ext: mime.includes("mp4") ? "mp4" : "webm" };
  };
})();
