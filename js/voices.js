// The pilots' Japanese lines: one recording per pilot in snd/pilots/, holding all of that pilot's lines one after another.
// CLIPS[pilot][moment][n] = [start, length] in seconds, for line n of the same moment in js/i18n.js. A moment that is not listed stays silent.
// tools/voices-test.mjs checks that every clip has its line, in both languages.
export const reel = (id) => `snd/pilots/${id}.mp3`;
export const CLIPS = {
  marti: { start: [[0.1, 1.16], [1.41, 1.86]], pass: [[3.42, 0.91], [4.48, 1.03]], clash: [[5.66, 1.63], [7.44, 1.41]], win: [[9.0, 1.35], [10.5, 1.07]], lose: [[11.72, 1.19], [13.06, 0.96]], shock: [[14.17, 1.75]], fall: [[16.07, 2.22]] },
  vatoz: { start: [[0.1, 0.84], [1.09, 1.1]], pass: [[2.34, 1.31], [3.8, 1.07]], clash: [[5.02, 1.78], [6.95, 0.67]], win: [[7.77, 0.63], [8.55, 1.38]], lose: [[10.08, 1.37], [11.6, 0.68]], shock: [[12.43, 1.48]], fall: [[14.06, 1.33]] },
  kilic: { start: [[0.1, 1.39], [1.64, 1.98]], pass: [[3.77, 1.24], [5.16, 1.67]], clash: [[6.98, 1.26], [8.39, 0.85]], win: [[9.39, 0.65], [10.19, 1.69]], lose: [[12.03, 2.55], [14.73, 1.72]], shock: [[16.6, 1.95]], fall: [[18.7, 1.45]] },
  yengec: { start: [[0.1, 2.35], [2.6, 0.93]], pass: [[3.68, 1.5], [5.33, 1.97]], clash: [[7.45, 1.96], [9.56, 1.0]], win: [[10.71, 1.65], [12.51, 1.91]], lose: [[14.57, 1.73], [16.45, 1.15]], shock: [[17.75, 1.8]], fall: [[19.7, 1.36]] },
};
