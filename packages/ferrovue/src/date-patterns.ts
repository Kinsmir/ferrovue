/**
 * The pattern `Intl.DateTimeFormat` formats with, worked out as V8 works it out with ICU: a port of
 * the parts of ICU 78's `DateTimePatternGenerator` (`dtptngen.cpp`) and `SimpleDateFormat`
 * (`smpdtfmt.cpp`), and of V8's `js-date-time-format.cc`, that the options ferrovue writes reach.
 */

const DT_NARROW = -0x101;
const DT_SHORTER = -0x102;
const DT_SHORT = -0x103;
const DT_LONG = -0x104;
const DT_NUMERIC = 0x100;
const DT_DELTA = 0x10;
const EXTRA_FIELD = 0x10000;
const MISSING_FIELD = 0x1000;

/** ICU's `UDateTimePatternField`. */
const F = {
  ERA: 0,
  YEAR: 1,
  QUARTER: 2,
  MONTH: 3,
  WEEK_OF_YEAR: 4,
  WEEK_OF_MONTH: 5,
  WEEKDAY: 6,
  DAY_OF_YEAR: 7,
  DAY_OF_WEEK_IN_MONTH: 8,
  DAY: 9,
  DAYPERIOD: 10,
  HOUR: 11,
  MINUTE: 12,
  SECOND: 13,
  FRACTIONAL_SECOND: 14,
  ZONE: 15,
} as const;
const FIELD_COUNT = 16;

/** ICU's `dtTypes`: a pattern letter, its field, its type and the fewest letters of the row. */
const ROWS: [string, number, number, number][] = [
  ["G", F.ERA, DT_SHORT, 1],
  ["G", F.ERA, DT_LONG, 4],
  ["G", F.ERA, DT_NARROW, 5],
  ["y", F.YEAR, DT_NUMERIC, 1],
  ["Y", F.YEAR, DT_NUMERIC + DT_DELTA, 1],
  ["u", F.YEAR, DT_NUMERIC + 2*DT_DELTA, 1],
  ["r", F.YEAR, DT_NUMERIC + 3*DT_DELTA, 1],
  ["U", F.YEAR, DT_SHORT, 1],
  ["U", F.YEAR, DT_LONG, 4],
  ["U", F.YEAR, DT_NARROW, 5],
  ["Q", F.QUARTER, DT_NUMERIC, 1],
  ["Q", F.QUARTER, DT_SHORT, 3],
  ["Q", F.QUARTER, DT_LONG, 4],
  ["Q", F.QUARTER, DT_NARROW, 5],
  ["q", F.QUARTER, DT_NUMERIC + DT_DELTA, 1],
  ["q", F.QUARTER, DT_SHORT - DT_DELTA, 3],
  ["q", F.QUARTER, DT_LONG - DT_DELTA, 4],
  ["q", F.QUARTER, DT_NARROW - DT_DELTA, 5],
  ["M", F.MONTH, DT_NUMERIC, 1],
  ["M", F.MONTH, DT_SHORT, 3],
  ["M", F.MONTH, DT_LONG, 4],
  ["M", F.MONTH, DT_NARROW, 5],
  ["L", F.MONTH, DT_NUMERIC + DT_DELTA, 1],
  ["L", F.MONTH, DT_SHORT - DT_DELTA, 3],
  ["L", F.MONTH, DT_LONG - DT_DELTA, 4],
  ["L", F.MONTH, DT_NARROW - DT_DELTA, 5],
  ["l", F.MONTH, DT_NUMERIC + DT_DELTA, 1],
  ["w", F.WEEK_OF_YEAR, DT_NUMERIC, 1],
  ["W", F.WEEK_OF_MONTH, DT_NUMERIC, 1],
  ["E", F.WEEKDAY, DT_SHORT, 1],
  ["E", F.WEEKDAY, DT_LONG, 4],
  ["E", F.WEEKDAY, DT_NARROW, 5],
  ["E", F.WEEKDAY, DT_SHORTER, 6],
  ["c", F.WEEKDAY, DT_NUMERIC + 2*DT_DELTA, 1],
  ["c", F.WEEKDAY, DT_SHORT - 2*DT_DELTA, 3],
  ["c", F.WEEKDAY, DT_LONG - 2*DT_DELTA, 4],
  ["c", F.WEEKDAY, DT_NARROW - 2*DT_DELTA, 5],
  ["c", F.WEEKDAY, DT_SHORTER - 2*DT_DELTA, 6],
  ["e", F.WEEKDAY, DT_NUMERIC + DT_DELTA, 1],
  ["e", F.WEEKDAY, DT_SHORT - DT_DELTA, 3],
  ["e", F.WEEKDAY, DT_LONG - DT_DELTA, 4],
  ["e", F.WEEKDAY, DT_NARROW - DT_DELTA, 5],
  ["e", F.WEEKDAY, DT_SHORTER - DT_DELTA, 6],
  ["d", F.DAY, DT_NUMERIC, 1],
  ["d", F.DAY, DT_SHORT, 3],
  ["g", F.DAY, DT_NUMERIC + DT_DELTA, 1],
  ["D", F.DAY_OF_YEAR, DT_NUMERIC, 1],
  ["F", F.DAY_OF_WEEK_IN_MONTH, DT_NUMERIC, 1],
  ["a", F.DAYPERIOD, DT_SHORT, 1],
  ["a", F.DAYPERIOD, DT_LONG, 4],
  ["a", F.DAYPERIOD, DT_NARROW, 5],
  ["b", F.DAYPERIOD, DT_SHORT - DT_DELTA, 1],
  ["b", F.DAYPERIOD, DT_LONG - DT_DELTA, 4],
  ["b", F.DAYPERIOD, DT_NARROW - DT_DELTA, 5],
  ["B", F.DAYPERIOD, DT_SHORT - 3*DT_DELTA, 1],
  ["B", F.DAYPERIOD, DT_LONG - 3*DT_DELTA, 4],
  ["B", F.DAYPERIOD, DT_NARROW - 3*DT_DELTA, 5],
  ["H", F.HOUR, DT_NUMERIC + 10*DT_DELTA, 1],
  ["k", F.HOUR, DT_NUMERIC + 11*DT_DELTA, 1],
  ["h", F.HOUR, DT_NUMERIC, 1],
  ["K", F.HOUR, DT_NUMERIC + DT_DELTA, 1],
  ["J", F.HOUR, DT_NUMERIC + 5*DT_DELTA, 1],
  ["j", F.HOUR, DT_NUMERIC + 6*DT_DELTA, 1],
  ["C", F.HOUR, DT_NUMERIC + 7*DT_DELTA, 1],
  ["m", F.MINUTE, DT_NUMERIC, 1],
  ["s", F.SECOND, DT_NUMERIC, 1],
  ["A", F.SECOND, DT_NUMERIC + DT_DELTA, 1],
  ["S", F.FRACTIONAL_SECOND, DT_NUMERIC, 1],
  ["v", F.ZONE, DT_SHORT - 2*DT_DELTA, 1],
  ["v", F.ZONE, DT_LONG - 2*DT_DELTA, 4],
  ["z", F.ZONE, DT_SHORT, 1],
  ["z", F.ZONE, DT_LONG, 4],
  ["Z", F.ZONE, DT_NARROW - DT_DELTA, 1],
  ["Z", F.ZONE, DT_LONG - DT_DELTA, 4],
  ["Z", F.ZONE, DT_SHORT - DT_DELTA, 5],
  ["O", F.ZONE, DT_SHORT - DT_DELTA, 1],
  ["O", F.ZONE, DT_LONG - DT_DELTA, 4],
  ["V", F.ZONE, DT_SHORT - DT_DELTA, 1],
  ["V", F.ZONE, DT_LONG - DT_DELTA, 2],
  ["V", F.ZONE, DT_LONG-1 - DT_DELTA, 3],
  ["V", F.ZONE, DT_LONG-2 - DT_DELTA, 4],
  ["X", F.ZONE, DT_NARROW - DT_DELTA, 1],
  ["X", F.ZONE, DT_SHORT - DT_DELTA, 2],
  ["X", F.ZONE, DT_LONG - DT_DELTA, 4],
  ["x", F.ZONE, DT_NARROW - DT_DELTA, 1],
  ["x", F.ZONE, DT_SHORT - DT_DELTA, 2],
  ["x", F.ZONE, DT_LONG - DT_DELTA, 4],
];

/** The row of `dtTypes` a field of letters is, as `FormatParser::getCanonicalIndex` finds it. */
function rowOf(item: string): number {
  const ch = item[0]!;
  for (let k = 1; k < item.length; k++) if (item[k] !== ch) return -1;
  let best = -1;
  for (let i = 0; i < ROWS.length; i++) {
    if (ROWS[i]![0] !== ch) continue;
    best = i;
    const next = ROWS[i + 1];
    if (next === undefined || next[0] !== ch) return i;
    if (next[3] <= item.length) continue;
    return i;
  }
  return best;
}

/** A pattern's items, as `FormatParser::set` splits it: runs of one ASCII letter, and each other
 * character on its own. */
function items(pattern: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < pattern.length) {
    const c = pattern[i]!;
    if (/[A-Za-z]/.test(c)) {
      let n = 1;
      while (pattern[i + n] === c) n++;
      out.push(pattern.slice(i, i + n));
      i += n;
    } else {
      out.push(c);
      i++;
    }
  }
  return out;
}

/** `FormatParser::getQuoteLiteral`: the quoted text starting at `items[at]`, and the index of its
 * last item. */
function quoteLiteral(list: string[], at: number): [string, number] {
  let i = at;
  let quote = "";
  if (list[i] === "'") {
    quote += list[i];
    i++;
  }
  while (i < list.length) {
    if (list[i] === "'") {
      if (list[i + 1] === "'") {
        quote += "''";
        i += 2;
        continue;
      }
      quote += "'";
      break;
    }
    quote += list[i];
    i++;
  }
  return [quote, i];
}

/** ICU's `PtnSkeleton`. */
interface Skeleton {
  type: number[];
  original: string[];
  baseOriginal: string[];
  addedDefaultDayPeriod: boolean;
}

/** `DateTimeMatcher::set`. */
function skeletonOf(pattern: string): Skeleton {
  const s: Skeleton = { type: Array<number>(FIELD_COUNT).fill(0), original: Array<string>(FIELD_COUNT).fill(""), baseOriginal: Array<string>(FIELD_COUNT).fill(""), addedDefaultDayPeriod: false };
  const list = items(pattern);
  for (let i = 0; i < list.length; i++) {
    const value = list[i]!;
    if (value[0] === "'") {
      i = quoteLiteral(list, i)[1];
      continue;
    }
    const index = rowOf(value);
    if (index < 0) continue;
    const [ch, field, type, minLen] = ROWS[index]!;
    s.original[field] = value;
    s.baseOriginal[field] = ch.repeat(minLen);
    s.type[field] = type > 0 ? type + value.length : type;
  }
  if (s.original[F.MINUTE] !== "" && s.original[F.FRACTIONAL_SECOND] !== "" && s.original[F.SECOND] === "") {
    s.original[F.SECOND] = "s";
    s.baseOriginal[F.SECOND] = "s";
    s.type[F.SECOND] = DT_NUMERIC + 1;
  }
  if (s.original[F.HOUR] !== "") {
    const h = s.original[F.HOUR]![0];
    if (h === "h" || h === "K") {
      if (s.original[F.DAYPERIOD] === "") {
        s.original[F.DAYPERIOD] = "a";
        s.baseOriginal[F.DAYPERIOD] = "a";
        s.type[F.DAYPERIOD] = DT_SHORT;
        s.addedDefaultDayPeriod = true;
      }
    } else {
      s.original[F.DAYPERIOD] = "";
      s.baseOriginal[F.DAYPERIOD] = "";
      s.type[F.DAYPERIOD] = 0;
    }
  }
  return s;
}

const joined = (fields: string[]): string => fields.join("");

/** `PtnSkeleton::getSkeleton`, as `DateTimePatternGenerator::staticGetSkeleton` gives it. */
export function staticSkeleton(pattern: string): string {
  const s = skeletonOf(pattern);
  let result = joined(s.original);
  if (s.addedDefaultDayPeriod) {
    const at = result.indexOf("a");
    if (at >= 0) result = result.slice(0, at) + result.slice(at + 1);
  }
  return result;
}

interface Element {
  basePattern: string;
  skeleton: Skeleton;
  pattern: string;
  specified: boolean;
}

/** ICU's `PatternMap`: lists by the first letter of their base pattern, `A` to `Z` then `a` to `z`. */
class PatternMap {
  readonly boot: Element[][] = Array.from({ length: 52 }, () => []);

  list(basePattern: string): Element[] | null {
    const c = basePattern.charCodeAt(0);
    if (c >= 65 && c <= 90) return this.boot[c - 65]!;
    if (c >= 97 && c <= 122) return this.boot[26 + c - 97]!;
    return null;
  }

  add(basePattern: string, skeleton: Skeleton, pattern: string, specified: boolean): void {
    const list = this.list(basePattern);
    if (list === null) return;
    const dup = list.find((e) => e.basePattern === basePattern && e.skeleton.type.every((t, i) => t === skeleton.type[i]));
    if (dup === undefined) list.push({ basePattern, skeleton, pattern, specified });
    else {
      dup.pattern = pattern;
      dup.specified = specified;
    }
  }

  fromBasePattern(basePattern: string): Element | null {
    return this.list(basePattern)?.find((e) => e.basePattern === basePattern) ?? null;
  }

  fromSkeleton(skeleton: Skeleton): Element | null {
    const first = joined(skeleton.baseOriginal);
    const original = joined(skeleton.original);
    return this.list(first)?.find((e) => joined(e.skeleton.original) === original) ?? null;
  }

  *all(): Generator<Element> {
    for (const list of this.boot) yield* list;
  }
}

/** What ICU's pattern generator reads of a locale. */
export interface GeneratorData {
  /** The standard patterns, time then date, full to short. */
  timeFormats: [string, string, string, string];
  dateFormats: [string, string, string, string];
  /** `availableFormats`, in the order ICU's resource sink gives them. */
  available: [string, string][];
  /** How a date and a time are joined, full to short. */
  glue: [string, string, string, string];
  /** The locale's default hour letter. */
  hour: string;
}

const CANONICAL_ITEMS = ["G", "y", "Q", "M", "w", "W", "E", "D", "F", "d", "a", "H", "m", "s", "S", "v"];

/** ICU's `DateTimePatternGenerator` for one locale. */
export class PatternGenerator {
  private readonly map = new PatternMap();
  private readonly hour: string;
  private readonly glue: [string, string, string, string];

  constructor(data: GeneratorData, standard = true) {
    for (const item of CANONICAL_ITEMS) this.addPattern(item, null, false);
    if (standard) for (const p of [...data.timeFormats, ...data.dateFormats]) this.addPattern(p, null, false);
    const set = new Set<string>();
    for (const [key, pattern] of data.available) {
      if (set.has(key)) continue;
      set.add(key);
      this.addPattern(pattern, key, true);
    }
    this.hour = data.hour;
    this.glue = data.glue;
  }

  /** `addPatternWithOptionalSkeleton`. */
  private addPattern(pattern: string, skeletonToUse: string | null, override: boolean): void {
    const skeleton = skeletonOf(skeletonToUse ?? pattern);
    const basePattern = joined(skeleton.baseOriginal);
    const base = this.map.fromBasePattern(basePattern);
    if (base !== null && (!base.specified || (skeletonToUse !== null && !override)) && !override) return;
    const dup = this.map.fromSkeleton(skeleton);
    if (dup !== null && (!override || (skeletonToUse !== null && dup.specified))) return;
    this.map.add(basePattern, skeleton, pattern, skeletonToUse !== null);
  }

  /** `getBestRaw`: the nearest pattern, its specified skeleton, and the fields it misses. */
  private bestRaw(source: Skeleton, includeMask: number): { pattern: string; specified: Skeleton | null; missing: number; extra: number } | null {
    let bestDistance = 0x7fffffff;
    let bestMissing = -1;
    let best: { pattern: string; specified: Skeleton | null; missing: number; extra: number } | null = null;
    for (const trial of this.map.all()) {
      if (!yearLengthIsCompatible(source, trial.skeleton)) continue;
      let distance = 0;
      let missing = 0;
      let extra = 0;
      for (let i = 0; i < FIELD_COUNT; i++) {
        const mine = (includeMask & (1 << i)) === 0 ? 0 : source.type[i]!;
        const other = trial.skeleton.type[i]!;
        if (mine === other) continue;
        if (mine === 0) {
          distance += EXTRA_FIELD;
          extra |= 1 << i;
        } else if (other === 0) {
          distance += MISSING_FIELD;
          missing |= 1 << i;
        } else distance += Math.abs(mine - other);
      }
      if (distance < bestDistance || (distance === bestDistance && bestMissing < missing)) {
        bestDistance = distance;
        bestMissing = missing;
        const found = this.map.fromSkeleton(trial.skeleton)!;
        best = { pattern: found.pattern, specified: found.specified ? found.skeleton : null, missing, extra };
        if (distance === 0) break;
      }
    }
    return best;
  }

  /** `getBestPattern` with `UDATPG_MATCH_HOUR_FIELD_LENGTH`, or `null` where it would append
   * fields, which ferrovue does not write. */
  bestPattern(skeletonText: string): string | null {
    const request = skeletonOf(skeletonText);
    const all = request.type.reduce((m, t, i) => (t === 0 ? m : m | (1 << i)), 0);
    const best = this.bestRaw(request, -1);
    if (best === null) return null;
    if (best.missing === 0 && best.extra === 0) return this.adjusted(best.pattern, best.specified, request);
    const dateMask = (1 << F.DAYPERIOD) - 1;
    const timeMask = (1 << FIELD_COUNT) - 1 - dateMask;
    const date = this.bestAppending(request, all & dateMask);
    const time = this.bestAppending(request, all & timeMask);
    if (date === null || time === null) return null;
    if (date === "") return time === "" ? "" : time;
    if (time === "") return date;
    const month = request.baseOriginal[F.MONTH]!.length;
    const style = month === 4 ? (request.baseOriginal[F.WEEKDAY] !== "" ? 0 : 1) : month === 3 ? 2 : 3;
    return format2(this.glue[style], time, date);
  }

  private bestAppending(request: Skeleton, fields: number): string | null {
    if (fields === 0) return "";
    const best = this.bestRaw(request, fields);
    if (best === null || best.missing !== 0) return null;
    return this.adjusted(best.pattern, best.specified, request);
  }

  /** `adjustFieldTypes` with `UDATPG_MATCH_HOUR_FIELD_LENGTH`. */
  private adjusted(pattern: string, specified: Skeleton | null, request: Skeleton): string {
    let out = "";
    const list = items(pattern);
    for (let i = 0; i < list.length; i++) {
      let field = list[i]!;
      if (field[0] === "'") {
        const [quote, end] = quoteLiteral(list, i);
        out += quote;
        i = end;
        continue;
      }
      const index = rowOf(field);
      if (index < 0) {
        out += field;
        continue;
      }
      const [, typeValue, rowType] = ROWS[index]!;
      if (request.type[typeValue] !== 0) {
        const reqFieldChar = request.original[typeValue]![0]!;
        let reqFieldLen = request.original[typeValue]!.length;
        if (reqFieldChar === "E" && reqFieldLen < 3) reqFieldLen = 3;
        let adjFieldLen = reqFieldLen;
        if (typeValue === F.MINUTE || typeValue === F.SECOND) adjFieldLen = field.length;
        else if (specified !== null && reqFieldChar !== "c" && reqFieldChar !== "e") {
          const skelFieldLen = specified.original[typeValue]!.length;
          const patNumeric = rowType > 0;
          const reqNumeric = request.type[typeValue]! > 0;
          if (skelFieldLen === reqFieldLen || patNumeric !== reqNumeric) adjFieldLen = field.length;
        }
        let c = typeValue !== F.HOUR && typeValue !== F.MONTH && typeValue !== F.WEEKDAY && (typeValue !== F.YEAR || reqFieldChar === "Y") ? reqFieldChar : field[0]!;
        if (c === "E" && adjFieldLen < 3) c = "e";
        if (typeValue === F.HOUR) {
          const d = this.hour;
          if (reqFieldChar === d) c = d;
          else if (reqFieldChar === "h" && d === "K") c = "K";
          else if (reqFieldChar === "H" && d === "k") c = "k";
          else if (reqFieldChar === "k" && d === "H") c = "H";
          else if (reqFieldChar === "K" && d === "h") c = "h";
        }
        field = c.repeat(adjFieldLen);
      }
      out += field;
    }
    return out;
  }
}

function yearLengthIsCompatible(request: Skeleton, trial: Skeleton): boolean {
  if (request.type[F.YEAR]! <= 0 || trial.type[F.YEAR]! <= 0) return true;
  return trial.original[F.YEAR]!.length !== 2 || request.original[F.YEAR]!.length === 2;
}

/** `SimpleFormatter` of a two-argument pattern such as `{1}, {0}`: `''` is an apostrophe, and an
 * apostrophe before a brace quotes up to the next one; any other apostrophe is kept, so that the
 * result is still a date pattern with its quoted text. */
export function format2(pattern: string, zero: string, one: string): string {
  let out = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]!;
    if (c === "{" && (pattern[i + 1] === "0" || pattern[i + 1] === "1") && pattern[i + 2] === "}") {
      out += pattern[i + 1] === "0" ? zero : one;
      i += 2;
    } else if (c === "'" && pattern[i + 1] === "'") {
      out += "'";
      i++;
    } else if (c === "'" && (pattern[i + 1] === "{" || pattern[i + 1] === "}")) {
      const end = pattern.indexOf("'", i + 1);
      out += pattern.slice(i + 1, end < 0 ? pattern.length : end);
      i = end < 0 ? pattern.length : end;
    } else out += c;
  }
  return out;
}
