// Who's who: old Arabic names, given once and kept until the agent closes. Pure, so it can be tested.
import { LOOKS, hash } from "./logic.js";
import { hobbyOf, pick } from "./hobbies.js";

/** Names from pre-Islamic and early Arabic poetry, legend and history: [Latin, Arabic]. */
export const WOMEN = [
  ["Abla", "عبلة"], ["Layla", "ليلى"], ["Khansa", "الخنساء"], ["Zarqa", "زرقاء"], ["Balqis", "بلقيس"], ["Zabba", "الزباء"],
  ["Hind", "هند"], ["Lubna", "لبنى"], ["Buthayna", "بثينة"], ["Azza", "عزة"], ["Mayya", "مية"], ["Suad", "سعاد"], ["Arwa", "أروى"],
  ["Salma", "سلمى"], ["Afra", "عفراء"], ["Jalila", "جليلة"], ["Umayma", "أميمة"], ["Rabab", "رباب"], ["Asma", "أسماء"], ["Unayza", "عنيزة"],
];
export const MEN = [
  ["Antarah", "عنترة"], ["Hatim", "حاتم"], ["Zuhayr", "زهير"], ["Labid", "لبيد"], ["Tarafa", "طرفة"], ["Muhalhil", "المهلهل"],
  ["Kulayb", "كليب"], ["Qays", "قيس"], ["Aws", "أوس"], ["Harith", "الحارث"], ["Adnan", "عدنان"], ["Qahtan", "قحطان"], ["Mudar", "مضر"],
  ["Wael", "وائل"], ["Jassas", "جساس"], ["Shanfara", "الشنفرى"], ["Durayd", "دريد"], ["Luqman", "لقمان"], ["Numan", "النعمان"], ["Mundhir", "المنذر"],
];
const pool = (look) => (LOOKS[look].bun ? WOMEN : MEN);

/** Gives everyone in `ids` without a name one nobody here has, the least common face, and a hobby by lot. Same object back if nothing changed. */
export function hire(crew, ids, random = Math.random) {
  let out = crew;
  const hobby = () => pick(Object.values(out).map((c) => c.hobby), random);
  for (const id of ids) {
    if (out[id]) { if (!hobbyOf(out[id].hobby)) out = { ...out, [id]: { ...out[id], hobby: hobby() } }; continue; }
    const taken = Object.values(out), h = hash(id);
    const uses = LOOKS.map((_, i) => taken.filter((c) => c.look === i).length), least = Math.min(...uses);
    const faces = uses.flatMap((n, i) => (n === least ? [i] : [])), look = faces[h % faces.length];
    const names = pool(look), count = (n) => taken.filter((c) => c.name === n).length;
    const fewest = Math.min(...names.map((n) => count(n[0]))), free = names.filter((n) => count(n[0]) === fewest);
    const [name, arabic] = free[(h >>> 3) % free.length];
    out = { ...out, [id]: { name, arabic, look, hobby: hobby() } };
  }
  return out;
}
/** The helpers at work, longest here first, each with a name nobody else has. `known` keeps names while they stay. */
export function assist(known, ids, taken) {
  const out = {}, used = new Set(taken), all = [...MEN, ...WOMEN];
  for (const id of ids) if (known[id]) { out[id] = known[id]; used.add(known[id][0]); }
  for (const id of ids) {
    if (out[id]) continue;
    const free = all.filter((n) => !used.has(n[0])), from = free.length ? free : all;
    out[id] = from[hash(id) % from.length]; used.add(out[id][0]);
  }
  return out;
}
/** Drops the ones who left. Same object back if nobody did. */
export function release(crew, gone) {
  const keep = Object.entries(crew).filter(([id]) => !gone(id));
  return keep.length === Object.keys(crew).length ? crew : Object.fromEntries(keep);
}

/** The repo's name from `git rev-parse --git-common-dir --show-toplevel`: worktrees count as their repo. */
export function repoName(out) {
  const [common, top] = String(out).trim().split("\n"), last = (p) => p?.replace(/\/+$/, "").split("/").pop() ?? "";
  return /\/\.git\/?$/.test(common ?? "") ? last(common.replace(/\/\.git\/?$/, "")) : last(top) || last(common).replace(/\.git$/, "");
}
export const folderName = (path, home) => (!path ? "" : path === home ? "~" : path.replace(/\/+$/, "").split("/").pop() || "/");
