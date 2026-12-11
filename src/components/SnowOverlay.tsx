const FLAKES = [
  { left: '6%', size: 3, duration: '14s', delay: '-2s' },
  { left: '14%', size: 2, duration: '18s', delay: '-9s' },
  { left: '23%', size: 4, duration: '15s', delay: '-5s' },
  { left: '34%', size: 2, duration: '21s', delay: '-11s' },
  { left: '44%', size: 3, duration: '16s', delay: '-3s' },
  { left: '53%', size: 2, duration: '19s', delay: '-14s' },
  { left: '64%', size: 4, duration: '17s', delay: '-7s' },
  { left: '73%', size: 2, duration: '20s', delay: '-12s' },
  { left: '84%', size: 3, duration: '15s', delay: '-4s' },
  { left: '92%', size: 3, duration: '17s', delay: '-8s' },
];

export function SnowOverlay() {
  return (
    <div aria-hidden="true" className="fixed inset-0 overflow-hidden pointer-events-none z-0">
      {FLAKES.map((flake, idx) => (
        <span
          key={idx}
          className="snow-flake"
          style={{
            left: flake.left,
            width: `${flake.size}px`,
            height: `${flake.size}px`,
            animationDuration: flake.duration,
            animationDelay: flake.delay,
          }}
        />
      ))}
    </div>
  );
}
