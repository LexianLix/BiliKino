export function BiliKinoMark({
  size = 26,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="48"
        y="48"
        width="928"
        height="928"
        rx="228"
        fill="#0F1115"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="12"
      />
      <line
        x1="336"
        y1="206"
        x2="434"
        y2="320"
        stroke="#FFFFFF"
        strokeWidth="58"
        strokeLinecap="round"
      />
      <line
        x1="688"
        y1="206"
        x2="590"
        y2="320"
        stroke="#FFFFFF"
        strokeWidth="58"
        strokeLinecap="round"
      />
      <rect x="184" y="312" width="656" height="480" rx="128" fill="#FFFFFF" />
      <rect x="328" y="464" width="76" height="176" rx="38" fill="#0F1115" />
      <path
        d="M506 479.8C506 462.6 524.5 451.8 539.5 460.2L683.2 532.4C699.4 540.5 699.4 563.5 683.2 571.6L539.5 643.8C524.5 652.2 506 641.4 506 624.2V479.8Z"
        fill="#0F1115"
      />
    </svg>
  );
}
