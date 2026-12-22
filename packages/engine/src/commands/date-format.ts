// The format strings of `date`, following gnulib's `nstrftime` in the C locale with the time zone
// UTC: `%F`, `%H:%M` and all others, with the flags `-`, `_`, `0`, `^` and `#` and a width.
// `printf '%(FORMAT)T'` of bash uses it too.

import { calendarDetails, type CalendarDetails, DAY_NAMES, MONTH_NAMES } from "./date-calendar";

/** The conversions that stand for others. */
const COMPOSITES: ReadonlyMap<string, string> = new Map([
  ["c", "%a %b %e %H:%M:%S %Y"],
  ["D", "%m/%d/%y"],
  ["F", "%Y-%m-%d"],
  ["r", "%I:%M:%S %p"],
  ["R", "%H:%M"],
  ["T", "%H:%M:%S"],
  ["x", "%m/%d/%y"],
  ["X", "%H:%M:%S"],
]);

/** A number with its usual width and padding. */
interface NumberField {
  readonly value: number;
  readonly width: number;
  readonly pad: "0" | " ";
}

const ZERO_OFFSETS: Readonly<Record<string, string>> = {
  z: "+0000",
  ":z": "+00:00",
  "::z": "+00:00:00",
  ":::z": "+00",
};

/** Writes the time `time` (milliseconds since the epoch) in `format`. */
export function formatDate(format: string, time: number): string {
  const details = calendarDetails(time);
  return format.replace(
    /%([-_0^#+]*)(\d*)([EO]?)(:{0,3})(.)/gsu,
    (
      directive: string,
      flags: string,
      widthText: string,
      _modifier,
      colons: string,
      conversion: string,
    ) => convert(details, time, { directive, flags, widthText, conversion: colons + conversion }),
  );
}

interface Directive {
  readonly directive: string;
  readonly flags: string;
  readonly widthText: string;
  readonly conversion: string;
}

function convert(
  details: CalendarDetails,
  time: number,
  { directive, flags, widthText, conversion }: Directive,
): string {
  const width = Number(widthText);
  const padding = Array.from(flags).findLast((flag) => "-_0+".includes(flag));
  if (conversion === "N") {
    return nanoseconds(time, padding, width);
  }
  const number = numberField(details, conversion);
  if (number !== undefined) {
    const sign = number.value < 0 ? "-" : "";
    const digits = String(Math.abs(number.value));
    const pad = padding === "_" ? " " : padding === "0" || padding === "+" ? "0" : number.pad;
    const size = padding === "-" ? width : Math.max(width, number.width);
    return pad === "0"
      ? sign + digits.padStart(size - sign.length, "0")
      : (sign + digits).padStart(size);
  }
  let text = textField(details, time, conversion);
  if (text === undefined) {
    return directive;
  }
  if (flags.includes("#") && (conversion === "p" || conversion === "Z")) {
    text = text.toLowerCase();
  } else if (flags.includes("^") || flags.includes("#")) {
    text = text.toUpperCase();
  }
  return text.padStart(width, padding === "0" || padding === "+" ? "0" : " ");
}

/** `%N`: the nanoseconds; a width is the number of digits. */
function nanoseconds(time: number, padding: string | undefined, width: number): string {
  const milliseconds = ((time % 1000) + 1000) % 1000;
  const digits = String(milliseconds).padStart(3, "0").padEnd(9, "0");
  const shown = width === 0 ? digits : digits.slice(0, width).padEnd(width, "0");
  return padding === "-" ? shown.replace(/^0+(?=\d)/u, "") : shown;
}

function numberField(details: CalendarDetails, conversion: string): NumberField | undefined {
  const field = (value: number, width: number, pad: "0" | " " = "0"): NumberField => ({
    value,
    width,
    pad,
  });
  const { year, month, day, hour, minute, second, weekday, dayOfYear } = details;
  const hourOfHalf = hour % 12 === 0 ? 12 : hour % 12;
  const lastTwo = (value: number): number => ((value % 100) + 100) % 100;
  switch (conversion) {
    case "C":
      return field(Math.floor(year / 100), 2);
    case "d":
      return field(day, 2);
    case "e":
      return field(day, 2, " ");
    case "g":
      return field(lastTwo(details.isoYear), 2);
    case "G":
      return field(details.isoYear, 4);
    case "H":
      return field(hour, 2);
    case "I":
      return field(hourOfHalf, 2);
    case "j":
      return field(dayOfYear, 3);
    case "k":
      return field(hour, 2, " ");
    case "l":
      return field(hourOfHalf, 2, " ");
    case "m":
      return field(month, 2);
    case "M":
      return field(minute, 2);
    case "q":
      return field(Math.ceil(month / 3), 1);
    case "S":
      return field(second, 2);
    case "u":
      return field(weekday === 0 ? 7 : weekday, 1);
    case "U":
      return field(Math.floor((dayOfYear + 6 - weekday) / 7), 2);
    case "V":
      return field(details.isoWeek, 2);
    case "w":
      return field(weekday, 1);
    case "W":
      return field(Math.floor((dayOfYear + 6 - ((weekday + 6) % 7)) / 7), 2);
    case "y":
      return field(lastTwo(year), 2);
    case "Y":
      return field(year, 4);
    default:
      return undefined;
  }
}

function textField(details: CalendarDetails, time: number, conversion: string): string | undefined {
  const composite = COMPOSITES.get(conversion);
  if (composite !== undefined) {
    return formatDate(composite, time);
  }
  const month = MONTH_NAMES[details.month - 1] ?? "";
  const weekday = DAY_NAMES[details.weekday] ?? "";
  const half = details.hour < 12 ? "AM" : "PM";
  switch (conversion) {
    case "%":
      return "%";
    case "a":
      return weekday.slice(0, 3);
    case "A":
      return weekday;
    case "b":
    case "h":
      return month.slice(0, 3);
    case "B":
      return month;
    case "n":
      return "\n";
    case "t":
      return "\t";
    case "p":
      return half;
    case "P":
      return half.toLowerCase();
    case "s":
      return String(Math.floor(time / 1000));
    case "Z":
      return "UTC";
    default:
      return ZERO_OFFSETS[conversion];
  }
}
