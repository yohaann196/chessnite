/** How numbers are written. */
export const clockText = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** time of day */
export const clock = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
export const count = (n: number) => Math.round(n).toLocaleString('en-US');
export const nth = (n: number) => ['', '1st', '2nd', '3rd'][n] ?? `${n}th`;
/** With "a" or "an" in front, the way it is said: an MPK, a KR-5, a gun post. */
export const one = (name: string) => {
  const s = /^[A-Z][a-z]* [a-z]/.test(name) ? name[0].toLowerCase() + name.slice(1) : name;
  return /^(the|an?|their|your) /.test(s) ? s : `${/^([aeiouAEIOU]|[FHLMNRSX](?![a-z]))/.test(s) ? 'an' : 'a'} ${s}`;
};
/** how long somebody has played */
export const span = (s: number) => {
  const m = Math.round(s / 60),
    h = Math.floor(m / 60);
  return h ? `${h} h ${m % 60} min` : `${m} min`;
};
