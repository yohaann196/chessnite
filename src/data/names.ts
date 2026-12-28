/** Surnames for everybody who has no page in the files. */
export const SURNAMES =
  'Abara Adler Alcott Almeida Anker Arslan Baird Balogun Barlow Becker Bjelica Blackwood Boone Brandt Brennan Calder Castell Cho Costa Crane Dahl Dempsey Diaz Doyle Drake Egan Eriksen Falk Farrow Ferreira Finch Forsyth Fuchs Gallo Garrick Goss Grau Haas Hale Hayashi Holt Horvat Ibarra Ivers Jansen Jarvis Kane Kapoor Keller Kilbride Kovacs Kowal Lachlan Lang Larsen Leclerc Lund Mackay Marsh Mbeki Meyer Mokoena Moran Nakata Navarro Novak Nyberg Okoro Olsen Ortega Osei Pace Pavlov Petrov Pike Quade Quinn Rask Reyes Rhodes Rossi Rourke Sato Schwarz Shaw Silva Sokol Sorensen Strand Sutter Tamura Tanner Thorpe Torres Ueda Varga Vance Vega Voss Walsh Weiss Wilde Wójcik Yates Yilmaz Zeller'.split(
    ' ',
  );
/** `n` different ones. */
export const surnames = (n: number, rnd = Math.random) =>
  [...SURNAMES]
    .map((s) => [rnd(), s] as const)
    .sort((a, b) => a[0] - b[0])
    .slice(0, n)
    .map((x) => x[1]);
