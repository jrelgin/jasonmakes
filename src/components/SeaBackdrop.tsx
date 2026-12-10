/**
 * SeaBackdrop — the fixed, static atmosphere behind every inner page in the
 * "Undertow" variation: a deep-sea gradient and two distant swells along the
 * bottom edge. Purely decorative and motionless — the only motion lives in
 * the masthead's drifting wave.
 */
export default function SeaBackdrop() {
  return (
    <div className="sea-backdrop" aria-hidden="true">
      <svg
        className="sea-backdrop__swell"
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
      >
        <title>Distant swells</title>
        <path
          d="M0 130 C 240 70 480 70 720 130 S 1200 190 1440 130 L1440 320 L0 320 Z"
          fill="var(--u-swell-1)"
        />
        <path
          d="M0 190 C 300 130 560 230 820 190 S 1240 130 1440 190 L1440 320 L0 320 Z"
          fill="var(--u-swell-2)"
        />
      </svg>
    </div>
  );
}
