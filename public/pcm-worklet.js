class PCMRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frames = [];
    this.length = 0;
    this.silent = 0;
    this.voiced = false;
    this.tick = 0;
    this.lastPartial = 0;
    this.utteranceId = 0;
    this.revision = 0;
  }
  emit(final) {
    const pcm = new Float32Array(this.length);
    let offset = 0;
    for (const frame of this.frames) {
      pcm.set(frame, offset);
      offset += frame.length;
    }
    this.port.postMessage(
      { pcm, utteranceId: this.utteranceId, revision: ++this.revision, final },
      [pcm.buffer],
    );
  }
  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    let energy = 0;
    for (let i = 0; i < input.length; i++) energy += input[i] * input[i];
    const rms = Math.sqrt(energy / input.length);
    this.tick += input.length;
    if (this.tick > sampleRate / 4) {
      this.port.postMessage({ level: rms });
      this.tick = 0;
    }
    this.frames.push(input.slice());
    this.length += input.length;
    if (rms > 0.008) {
      this.voiced = true;
      this.silent = 0;
    } else {
      this.silent += input.length;
    }
    if (
      this.length >= sampleRate * 8 ||
      (this.voiced &&
        this.length > sampleRate * 1.5 &&
        this.silent > sampleRate * 0.85)
    ) {
      if (this.voiced) this.emit(true);
      this.frames = [];
      this.length = 0;
      this.silent = 0;
      this.voiced = false;
      this.lastPartial = 0;
      this.utteranceId++;
      this.revision = 0;
    } else if (
      this.voiced &&
      this.length - this.lastPartial >= sampleRate * 2
    ) {
      this.lastPartial = this.length;
      this.emit(false);
    }
    return true;
  }
}
registerProcessor("pcm-recorder", PCMRecorder);
