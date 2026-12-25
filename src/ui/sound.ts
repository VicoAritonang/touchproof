/** Turns what is under the finger into sound: a low hum for outlines, a higher one for thin lines, noise for textures. */
export class TouchSound {
  private ctx?: AudioContext;
  private tone?: { osc: OscillatorNode; gain: GainNode };
  private hiss?: { gain: GainNode; filter: BiquadFilterNode };
  private spoken = '';
  on = false;

  async start() {
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext());
      const osc = c.createOscillator(), gain = c.createGain();
      osc.type = 'triangle'; gain.gain.value = 0; osc.connect(gain).connect(c.destination); osc.start();
      this.tone = { osc, gain };
      const buf = c.createBuffer(1, c.sampleRate, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource(), filter = c.createBiquadFilter(), g = c.createGain();
      src.buffer = buf; src.loop = true; filter.type = 'bandpass'; filter.frequency.value = 900; g.gain.value = 0;
      src.connect(filter).connect(g).connect(c.destination); src.start();
      this.hiss = { gain: g, filter };
    }
    await this.ctx.resume();
    this.on = true;
  }

  stop() { this.on = false; this.feel('blank', 0); window.speechSynthesis?.cancel(); }

  feel(under: string, pressure: number) {
    if (!this.ctx || !this.tone || !this.hiss) return;
    const t = this.ctx.currentTime, what = this.on ? under : 'blank', p = Math.min(1, pressure);
    const line = what === 'strong' || what === 'thin', tex = what === 'dots' || what === 'stripes' || what === 'diagonal';
    this.tone.osc.frequency.setTargetAtTime(what === 'strong' ? 165 : what === 'thin' ? 392 : 740, t, 0.01);
    this.tone.gain.gain.setTargetAtTime(line ? 0.16 * p + 0.03 : what === 'braille' ? 0.05 * p : 0, t, 0.015);
    this.hiss.filter.frequency.setTargetAtTime(what === 'dots' ? 600 : what === 'stripes' ? 1400 : 2600, t, 0.02);
    this.hiss.gain.gain.setTargetAtTime(tex ? 0.05 + 0.1 * p : 0, t, 0.02);
  }

  say(text: string) {
    if (!this.on || text === this.spoken || !('speechSynthesis' in window)) return;
    this.spoken = text;
    if (!text) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US'; u.rate = 0.95;
    speechSynthesis.speak(u);
  }
}
