// The IT office of Gnomefield GmbH at night (ROADMAP M4.D2, ADR 0134): the scene behind the start
// screen. A cut-away dollhouse room with a window onto the factory, a shelf of garden gnomes, the
// server rack whose LEDs blink, the coffee machine with its IP address, the printer on the second
// floor and the penguin at its desk. It is a flat SVG without outlines. Every shape gets its colour
// from a class in styles.css that reads a `--color-scene-*` token, so the colour schemes swap the
// whole picture; the scene writes no colour of its own (`office-scene.test.tsx` checks that). It is
// decorative and hidden from screen readers. The idle loops (LEDs, the monitor's glow, the
// penguin's blink) run on `--motion-duration-idle`, which "reduce motion" sets to 0ms.

/** The width and height of the scene's own coordinates. */
export const OFFICE_SCENE_WIDTH = 1440;
export const OFFICE_SCENE_HEIGHT = 900;

/** The LEDs of the server rack: their place and their kind. */
const RACK_LEDS: readonly { x: number; y: number; kind: "ok" | "busy" | "link" }[] = [
  { x: 1200, y: 340, kind: "ok" },
  { x: 1214, y: 340, kind: "ok" },
  { x: 1200, y: 390, kind: "ok" },
  { x: 1214, y: 390, kind: "busy" },
  { x: 1200, y: 440, kind: "ok" },
  { x: 1214, y: 440, kind: "ok" },
  { x: 1200, y: 490, kind: "ok" },
  { x: 1214, y: 490, kind: "link" },
  { x: 1200, y: 550, kind: "ok" },
  { x: 1200, y: 610, kind: "ok" },
  { x: 1214, y: 610, kind: "ok" },
];

/** The rack's units, from the top. */
const RACK_UNITS: readonly { y: number; height: number }[] = [
  { y: 320, height: 40 },
  { y: 370, height: 40 },
  { y: 420, height: 40 },
  { y: 470, height: 40 },
  { y: 520, height: 60 },
  { y: 590, height: 40 },
];

/** Three rhythms, so that the LEDs never blink together. */
const LED_RHYTHMS = ["", " scene__led--slow", " scene__led--quick"] as const;

export function OfficeScene({ className }: { readonly className?: string }) {
  return (
    <svg
      className={className === undefined ? "scene" : `scene ${className}`}
      viewBox={`0 0 ${String(OFFICE_SCENE_WIDTH)} ${String(OFFICE_SCENE_HEIGHT)}`}
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      {/* The room: back wall, side walls and floor of a cut-away dollhouse room. */}
      <polygon className="scene__wall" points="560,90 1380,90 1380,640 560,640" />
      <polygon className="scene__wall-side" points="480,0 560,90 560,640 480,720" />
      <polygon className="scene__wall-side" points="1440,0 1380,90 1380,640 1440,720" />
      <polygon
        className="scene__floor"
        points="480,720 560,640 1380,640 1440,720 1440,900 480,900"
      />
      <g className="scene__trim-line">
        <line x1="560" y1="700" x2="1440" y2="700" />
        <line x1="520" y1="780" x2="1440" y2="780" />
        <line x1="480" y1="870" x2="1440" y2="870" />
      </g>

      {/* The window: the night sky, the moon and the factory hall outside, where two lamps burn. */}
      <rect className="scene__sky scene__frame" x="620" y="140" width="300" height="220" rx="6" />
      <circle className="scene__paper" cx="860" cy="190" r="22" />
      <circle className="scene__sky" cx="850" cy="184" r="22" />
      <g className="scene__star">
        <circle cx="660" cy="180" r="2" />
        <circle cx="720" cy="210" r="1.5" />
        <circle cx="800" cy="170" r="1.5" />
        <circle cx="690" cy="240" r="1.5" />
      </g>
      <path
        className="scene__device"
        d="M624 356 V300 h70 l30 -24 v24 l30 -24 v24 l30 -24 v24 h132 v56z"
      />
      <rect className="scene__lamp scene__lamp--far" x="650" y="320" width="16" height="12" />
      <rect className="scene__lamp scene__lamp--farther" x="830" y="320" width="16" height="12" />
      {/* The window's middle bar lies in front of the view, so it is drawn after it. */}
      <line className="scene__frame" x1="770" y1="140" x2="770" y2="360" />

      {/* The shelf of garden gnomes. */}
      <rect className="scene__furniture" x="1000" y="250" width="300" height="12" rx="3" />
      <g>
        <polygon className="scene__gnome-hat" points="1040,248 1056,190 1072,248" />
        <rect className="scene__moss" x="1042" y="214" width="28" height="34" rx="8" />
        <circle className="scene__skin" cx="1056" cy="216" r="10" />
        <polygon className="scene__paper" points="1046,222 1056,240 1066,222" />
      </g>
      <g>
        <polygon className="scene__gnome-hat" points="1130,248 1150,176 1170,248" />
        <rect className="scene__coat" x="1132" y="208" width="36" height="40" rx="10" />
        <circle className="scene__skin" cx="1150" cy="210" r="12" />
        <polygon className="scene__paper" points="1138,218 1150,240 1162,218" />
      </g>
      <g>
        <polygon className="scene__lamp" points="1230,248 1244,200 1258,248" />
        <rect className="scene__gnome-hat" x="1231" y="220" width="26" height="28" rx="7" />
        <circle className="scene__skin" cx="1244" cy="222" r="9" />
        <polygon className="scene__paper" points="1236,228 1244,244 1252,228" />
      </g>

      {/* The server rack with its blinking LEDs. */}
      <rect className="scene__dark scene__frame" x="1170" y="300" width="170" height="380" rx="8" />
      <g className="scene__device">
        {RACK_UNITS.map((unit) => (
          <rect key={unit.y} x="1186" y={unit.y} width="138" height={unit.height} rx="3" />
        ))}
      </g>
      <g>
        {RACK_LEDS.map((led, index) => (
          <circle
            key={`${String(led.x)}-${String(led.y)}`}
            className={`scene__led scene__led--${led.kind}${LED_RHYTHMS[index % LED_RHYTHMS.length] ?? ""}`}
            cx={led.x}
            cy={led.y}
            r="4"
          />
        ))}
      </g>

      {/* The coffee machine with its IP address, the most stable server in the building. */}
      <rect className="scene__furniture" x="590" y="470" width="90" height="120" rx="8" />
      <rect className="scene__dark" x="604" y="486" width="62" height="26" rx="3" />
      <text className="scene__label" x="635" y="504" textAnchor="middle">
        10.0.4.2
      </text>
      <rect className="scene__device" x="610" y="540" width="50" height="38" rx="4" />
      <rect className="scene__paper" x="624" y="556" width="22" height="20" rx="3" />
      <rect className="scene__wood" x="560" y="590" width="150" height="14" rx="3" />

      {/* The desk, the monitor's glow and the monitor with a few lines of a terminal. */}
      <rect className="scene__wood" x="760" y="560" width="380" height="18" rx="4" />
      <rect className="scene__wood-dark" x="780" y="578" width="14" height="110" />
      <rect className="scene__wood-dark" x="1106" y="578" width="14" height="110" />
      <polygon className="scene__glow" points="860,420 1060,420 1140,560 780,560" />
      <rect className="scene__dark scene__frame" x="880" y="420" width="180" height="120" rx="8" />
      <g className="scene__screen-line">
        <rect x="896" y="438" width="88" height="6" rx="2" />
        <rect className="scene__screen-line--typed" x="896" y="456" width="60" height="6" rx="2" />
        <rect x="896" y="474" width="102" height="6" rx="2" />
        <rect x="896" y="492" width="88" height="6" rx="2" />
        <rect className="scene__screen-line--typed" x="988" y="492" width="10" height="6" rx="1" />
      </g>
      <rect className="scene__trim" x="958" y="540" width="24" height="20" />

      {/* The penguin: slim and upright, its beak the ">" of a prompt (ADR 0040). */}
      <g transform="translate(790 410)">
        <ellipse className="scene__dark" cx="40" cy="96" rx="40" ry="62" />
        <ellipse className="scene__paper" cx="50" cy="104" rx="24" ry="48" />
        <circle className="scene__dark" cx="46" cy="40" r="30" />
        <polyline className="scene__beak" points="70,34 86,42 70,50" />
        <circle className="scene__paper" cx="56" cy="34" r="5" />
        <circle className="scene__dark" cx="57" cy="34" r="2.5" />
        <rect className="scene__dark scene__eyelid" x="50" y="28" width="12" height="12" />
        <rect className="scene__lamp" x="22" y="152" width="22" height="8" rx="4" />
        <rect className="scene__lamp" x="50" y="152" width="22" height="8" rx="4" />
      </g>

      {/* The desk lamp, the warm light of the room. */}
      <polygon className="scene__lamp scene__lamp--light" points="1040,560 1092,478 1150,560" />
      <line className="scene__lamp-arm" x1="1128" y1="560" x2="1110" y2="478" />
      <polygon className="scene__lamp" points="1078,476 1118,466 1104,494" />

      {/* The printer from the second floor, broken as always. */}
      <rect className="scene__furniture" x="1180" y="700" width="140" height="70" rx="6" />
      <rect className="scene__paper" x="1196" y="690" width="108" height="14" rx="3" />
      <circle className="scene__led scene__led--fault scene__led--slow" cx="1302" cy="740" r="5" />
    </svg>
  );
}
