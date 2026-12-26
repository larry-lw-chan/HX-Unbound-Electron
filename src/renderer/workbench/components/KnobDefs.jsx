// The shared radial gradient used by the dial caps. It must exist before a control paints a
// knob, so it is ordinary React markup in the Workbench page instead of a body injection.
export default function KnobDefs() {
  return (
    <svg className="kg-defs" width="0" height="0" aria-hidden="true">
      <defs>
        <radialGradient id="kg" cx="35%" cy="28%" r="80%">
          <stop offset="0" stopColor="#4a4f5b" />
          <stop offset=".55" stopColor="#23262e" />
          <stop offset="1" stopColor="#15171c" />
        </radialGradient>
      </defs>
    </svg>
  );
}
