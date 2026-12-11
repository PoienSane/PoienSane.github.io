let ctx: AudioContext | null = null;
export function playSound(kind: "move" | "capture" | "check" | "end") {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = ctx ?? new AC();
    if (ctx.state === "suspended") ctx.resume();
    const t = ctx.currentTime;
    const tone = (freq: number, dur: number, vol: number, type: OscillatorType = "triangle", delay = 0) => {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t + delay);
      o.frequency.exponentialRampToValueAtTime(freq * 0.55, t + delay + dur);
      g.gain.setValueAtTime(vol, t + delay);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
      o.connect(g).connect(ctx!.destination);
      o.start(t + delay);
      o.stop(t + delay + dur + 0.02);
    };
    if (kind === "move") tone(260, 0.09, 0.22);
    else if (kind === "capture") {
      tone(190, 0.13, 0.35);
      tone(120, 0.12, 0.25, "square");
    } else if (kind === "check") {
      tone(420, 0.1, 0.25);
      tone(560, 0.14, 0.25, "triangle", 0.09);
    } else {
      tone(330, 0.25, 0.25, "sine");
      tone(247, 0.4, 0.25, "sine", 0.18);
    }
  } catch {
    /* ignore */
  }
}
