/** The browser's own voice and ears. Speech is made on this device. Listening uses the browser's service. */
export type Tongue = 'english' | 'indonesian' | 'other';
const CODE: Record<Tongue, string> = { english: 'en-US', indonesian: 'id-ID', other: '' };
interface Ears { lang: string; interimResults: boolean; onresult: (e: { results: { 0: { transcript: string }; isFinal: boolean }[] }) => void; onend: () => void; onerror: () => void; start(): void; abort(): void }
const Recogniser = (typeof window === 'undefined' ? undefined : (window as unknown as Record<string, unknown>).SpeechRecognition ?? (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as (new () => Ears) | undefined;
export const canListen = !!Recogniser, canSpeak = typeof speechSynthesis !== 'undefined';

export const hush = () => { if (canSpeak) speechSynthesis.cancel(); };
/** Says something and resolves when it has been said, or at once when there is no voice. */
export function say(text: string, tongue: Tongue): Promise<void> {
  if (!canSpeak || !text) return Promise.resolve();
  hush();
  return new Promise((done) => {
    const u = new SpeechSynthesisUtterance(text), voice = speechSynthesis.getVoices().find((v) => CODE[tongue] && v.lang.replace('_', '-').startsWith(CODE[tongue].slice(0, 2)));
    if (CODE[tongue]) u.lang = CODE[tongue];
    if (voice) u.voice = voice;
    u.onend = u.onerror = () => done();
    speechSynthesis.speak(u);
  });
}

let ears: Ears | null = null;
export const stopListening = () => { ears?.abort(); ears = null; };
/** Listens for one sentence. */
export function listen(tongue: Tongue, on: (soFar: string) => void): Promise<string> {
  if (!Recogniser) return Promise.resolve('');
  hush(); stopListening();
  return new Promise((done) => {
    const e = new Recogniser(); let heard = '';
    ears = e; e.lang = CODE[tongue] || navigator.language; e.interimResults = true;
    e.onresult = (r) => { heard = Array.from(r.results).map((x) => x[0].transcript).join(' '); on(heard); };
    e.onend = () => { if (ears === e) ears = null; done(heard.trim()); };
    e.onerror = () => {};
    e.start();
  });
}
