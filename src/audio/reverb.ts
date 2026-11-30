const SECONDS = 2.5;
const DECAY = 5;

/** A damp room: stereo noise that fades out exponentially. */
export function createReverb(ctx: BaseAudioContext): ConvolverNode {
  const length = Math.floor(ctx.sampleRate * SECONDS);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp((-DECAY * i) / length);
  }
  const convolver = ctx.createConvolver();
  convolver.buffer = impulse;
  return convolver;
}
