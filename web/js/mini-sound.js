/** Sound per card kind. minitokens plays its own files; a plain browser tab stays quiet. */
const SOUND = { permission: 'approval', question: 'question', waiting: 'question', done: 'finish', error: 'error' };

export function play(name) {
  globalThis.__TAURI__?.core?.invoke('play_sound', { name }).catch(() => {});
}

export const playFor = (kind) => SOUND[kind] && play(SOUND[kind]);
