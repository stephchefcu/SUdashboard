// What to call someone in a short phrase ("Shahnoza decides", "Good morning,
// Shahnoza!"). Names here are written both ways round — "Shahnoza Anvarova" and
// "Anvarova Shahnoza" — so the first word isn't always the given name. A word
// with a surname or patronymic ending (-ov/-ova, -ev/-eva, -yev/-yeva, -skiy/
// -skaya, -ovich/-ovna …) is skipped when another word isn't one. Short words
// ("Eva") are never taken for surnames. Kept identical to src/utils/names.js
// (src/utils/names.test.js compares them).

const FAMILY = /(?:ov|ova|ev|eva|yev|yeva|iy|skiy|skaya|ovich|evich|ovna|evna)$/i;
const isFamilyName = (w) => w.length >= 5 && FAMILY.test(w);

/** The given name in `name`, or `fallback` when there's no name. */
function givenName(name, fallback = "") {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return fallback;
  if (!isFamilyName(words[0])) return words[0];
  return words.find((w) => !isFamilyName(w)) || words[0];
}

module.exports = { givenName };
