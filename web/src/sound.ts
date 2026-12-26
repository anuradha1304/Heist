/** Tiny made-up sounds, so there are no audio files. Off until the player turns them on. */
type Note = [frequency: number, start: number, length: number, shape?: OscillatorType];

const SOUNDS = {
  step: [[420, 0, 0.06], [560, 0.07, 0.06]],
  mail: [[700, 0, 0.09], [940, 0.1, 0.16]],
  coin: [[990, 0, 0.07, "square"], [1320, 0.08, 0.28, "square"]],
  alarm: [[620, 0, 0.2, "sawtooth"], [440, 0.22, 0.2, "sawtooth"], [620, 0.44, 0.2, "sawtooth"]],
  won: [[523, 0, 0.12, "square"], [659, 0.13, 0.12, "square"], [784, 0.26, 0.12, "square"], [1047, 0.39, 0.4, "square"]],
  held: [[392, 0, 0.18], [330, 0.2, 0.18], [262, 0.4, 0.4]],
} satisfies Record<string, Note[]>;

let audio: AudioContext | undefined;

export const soundOn = () => localStorage.getItem("sound") === "on";

export function setSound(on: boolean) {
  localStorage.setItem("sound", on ? "on" : "off");
  if (on) play("mail");
}

export function play(name: keyof typeof SOUNDS, delay = 0) {
  if (!soundOn()) return;
  audio ??= new AudioContext();
  if (audio.state === "suspended") audio.resume();
  for (const [frequency, start, length, shape = "sine"] of SOUNDS[name] as Note[]) {
    const from = audio.currentTime + delay + start;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = shape;
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(shape === "sine" ? 0.12 : 0.04, from);
    volume.gain.exponentialRampToValueAtTime(0.0001, from + length);
    tone.connect(volume).connect(audio.destination);
    tone.start(from);
    tone.stop(from + length);
  }
}
