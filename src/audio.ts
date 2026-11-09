import type { SpeechRequest } from "../shared/types";
export function wavBase64(pcm: Float32Array, sampleRate: number) {
  const bytes = new Uint8Array(44 + pcm.length * 2);
  const v = new DataView(bytes.buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++)
      v.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, "RIFF");
  v.setUint32(4, 36 + pcm.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++)
    v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
export class AudioCapture {
  private stream?: MediaStream;
  private context?: AudioContext;
  private node?: AudioWorkletNode;
  private epoch = 0;
  async start(
    kind: "microphone" | "system",
    deviceId: string,
    sourceId: string,
    onSegment: (audio: string, metadata: Omit<SpeechRequest, "audio">) => void,
    onLevel: (level: number) => void,
    onEnded: () => void,
  ) {
    await this.stop();
    const epoch = this.epoch;
    const session = crypto.randomUUID();
    let stream: MediaStream;
    if (kind === "system") {
      await window.copilot.call("audio-grant", sourceId);
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
    } else
      stream = await navigator.mediaDevices.getUserMedia({
        audio: deviceId
          ? {
              deviceId: { exact: deviceId },
              echoCancellation: true,
              noiseSuppression: true,
            }
          : true,
        video: false,
      });
    if (epoch !== this.epoch) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error(
        "当前设备没有返回系统音频轨道，请检查系统播放设备和权限。",
      );
    }
    this.stream = stream;
    for (const track of stream.getAudioTracks()) track.onended = onEnded;
    const context = new AudioContext({ sampleRate: 16000 });
    this.context = context;
    try {
      await context.audioWorklet.addModule(
        new URL("./pcm-worklet.js", window.location.href).href,
      );
      if (epoch !== this.epoch) {
        await this.stop();
        return;
      }
      const source = context.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(context, "pcm-recorder");
      this.node = node;
      node.port.onmessage = (event) => {
        if (epoch !== this.epoch) return;
        if (event.data.pcm)
          onSegment(wavBase64(event.data.pcm, context.sampleRate), {
            utteranceId: session + ":" + event.data.utteranceId,
            revision: event.data.revision,
            final: event.data.final !== false,
          });
        if (event.data.level !== undefined) onLevel(event.data.level);
      };
      source.connect(node);
      const mute = context.createGain();
      mute.gain.value = 0;
      node.connect(mute);
      mute.connect(context.destination);
      await context.resume();
    } catch (error) {
      await this.stop();
      throw error;
    }
  }
  async stop() {
    this.epoch++;
    this.node?.disconnect();
    this.node = undefined;
    this.stream?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    this.stream = undefined;
    await this.context?.close().catch(() => {});
    this.context = undefined;
  }
}
