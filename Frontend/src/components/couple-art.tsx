import { useId } from "react";

/** Cartoon Telugu bride and groom holding hands. Fixed art colours, drawn at 360×480. */
export function CoupleArt({ className }: { className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const face = `cpFace${uid}`;
  const kurta = `cpKurta${uid}`;
  const saree = `cpSaree${uid}`;
  const gold = `cpGold${uid}`;
  const g = `url(#${gold})`;
  const dot = (cx: number, cy: number, r = 2.5, fill = "#F6D27A") => (
    <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={fill} />
  );

  return (
    <svg
      viewBox="0 0 360 480"
      className={className}
      role="img"
      aria-label="Cartoon bride and groom holding hands, wearing garlands"
    >
      <defs>
        <radialGradient id={face} cx="45%" cy="40%" r="70%">
          <stop offset="0" stopColor="#F4CBA8" />
          <stop offset="1" stopColor="#DC9C74" />
        </radialGradient>
        <linearGradient id={kurta} x1="0" x2="1">
          <stop offset="0" stopColor="#FFF8E8" />
          <stop offset="1" stopColor="#EAD6AC" />
        </linearGradient>
        <linearGradient id={saree} x1="0" x2="1">
          <stop offset="0" stopColor="#D42C40" />
          <stop offset="1" stopColor="#8E1424" />
        </linearGradient>
        <linearGradient id={gold} x1="0" x2="1">
          <stop offset="0" stopColor="#F6D27A" />
          <stop offset="1" stopColor="#C98F25" />
        </linearGradient>
      </defs>

      <ellipse cx="180" cy="466" rx="150" ry="12" fill="#3A1C17" opacity=".14" />
      {/* bride hair, behind everything */}
      <path
        d="M190 110 C184 50 220 34 250 34 C280 34 316 50 310 110 C314 140 300 160 290 168 L210 168 C200 160 186 140 190 110 Z"
        fill="#24120F"
      />

      {/* groom body */}
      <ellipse cx="88" cy="460" rx="14" ry="6" fill="#6B3A22" />
      <ellipse cx="132" cy="460" rx="14" ry="6" fill="#6B3A22" />
      <path
        d="M62 328 L158 328 L152 452 L118 452 L110 368 L102 452 L68 452 Z"
        fill="#FFF8EA"
        stroke="#E6D2A8"
        strokeWidth="1"
      />
      <rect x="68" y="442" width="34" height="10" fill={g} />
      <rect x="118" y="442" width="34" height="10" fill={g} />
      <path
        d="M60 178 Q64 154 94 150 L126 150 Q156 154 160 178 L168 336 L52 336 Z"
        fill={`url(#${kurta})`}
      />
      <rect x="52" y="326" width="116" height="10" fill={g} />
      <path d="M110 152 L110 322" stroke={g} strokeWidth="3" />
      {[200, 222, 244].map((y) => dot(110, y, 2.5, "#C98F25"))}
      <path
        d="M70 160 L84 156 L152 330 L136 336 Z"
        fill="#A3242B"
        stroke="#E3B04B"
        strokeWidth="2.5"
      />
      <path
        d="M86 160 C86 300 134 300 134 160"
        stroke="#EE8A1E"
        strokeWidth="11"
        fill="none"
        strokeLinecap="round"
        strokeDasharray="0 10"
      />
      <path
        d="M93 162 C93 286 127 286 127 162"
        stroke="#FFF4DA"
        strokeWidth="5"
        fill="none"
        strokeLinecap="round"
        strokeDasharray="0 7"
      />
      <path d="M66 182 L54 288" stroke="#F4E6C8" strokeWidth="22" strokeLinecap="round" />
      <path d="M154 182 L176 282" stroke="#EEDDB8" strokeWidth="22" strokeLinecap="round" />

      {/* bride body */}
      <path
        d="M214 230 L286 230 Q318 360 330 455 L170 455 Q182 360 214 230 Z"
        fill={`url(#${saree})`}
      />
      <path
        d="M244 238 L232 432 M256 238 L268 432 M250 238 L250 432"
        stroke="#F6D27A"
        strokeWidth="1.5"
        opacity=".6"
      />
      {[
        [208, 320],
        [292, 320],
        [198, 380],
        [302, 380],
        [222, 280],
        [278, 280],
        [214, 400],
        [286, 400],
      ].map(([x = 0, y = 0]) => dot(x, y))}
      <path d="M174 430 Q250 440 326 430 L330 455 L170 455 Z" fill={g} />
      <path d="M180 446 L320 446" stroke="#8A2230" strokeWidth="5" strokeDasharray="6 4" />
      <path d="M210 160 Q222 152 250 152 Q278 152 290 160 L292 232 L208 232 Z" fill="#1F5A3A" />
      <rect x="210" y="226" width="80" height="10" rx="4" fill={g} />
      <path
        d="M214 234 L234 236 L292 166 L278 156 Z"
        fill="#8A1424"
        stroke="#E3B04B"
        strokeWidth="2.5"
      />
      <path
        d="M286 158 L300 170 L304 330 L290 336 Z"
        fill="#7A1220"
        stroke="#E3B04B"
        strokeWidth="2"
      />
      <path d="M232 150 Q250 162 268 150" stroke={g} strokeWidth="5" fill="none" />
      <path d="M226 156 Q250 198 274 156" stroke={g} strokeWidth="3" fill="none" />
      <circle cx="250" cy="186" r="5" fill="#C62A3C" stroke="#E3B04B" strokeWidth="2" />
      <path
        d="M226 162 C226 300 274 300 274 162"
        stroke="#EE8A1E"
        strokeWidth="11"
        fill="none"
        strokeLinecap="round"
        strokeDasharray="0 10"
      />
      <path
        d="M233 164 C233 286 267 286 267 164"
        stroke="#FFF4DA"
        strokeWidth="5"
        fill="none"
        strokeLinecap="round"
        strokeDasharray="0 7"
      />
      <path d="M214 168 L208 190" stroke="#1F5A3A" strokeWidth="20" strokeLinecap="round" />
      <path d="M211 182 L186 284" stroke="#E2A57E" strokeWidth="13" strokeLinecap="round" />
      <path
        d="M182 266 L198 270 M184 258 L200 262"
        stroke="#E3B04B"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path d="M286 168 L292 190" stroke="#1F5A3A" strokeWidth="20" strokeLinecap="round" />
      <path d="M289 182 L302 288" stroke="#E2A57E" strokeWidth="13" strokeLinecap="round" />
      <path
        d="M292 266 L308 264 M291 258 L307 256"
        stroke="#E3B04B"
        strokeWidth="4"
        strokeLinecap="round"
      />

      {/* hands: the pair meets in the middle */}
      <circle cx="303" cy="295" r="8" fill="#E2A57E" />
      <circle cx="54" cy="296" r="9" fill="#E2A57E" />
      <circle cx="179" cy="290" r="9" fill="#E2A57E" />
      <circle cx="186" cy="292" r="8" fill="#EAB088" />

      {/* groom head */}
      <rect x="100" y="138" width="20" height="20" rx="6" fill="#E2A57E" />
      <ellipse cx="62" cy="108" rx="7" ry="10" fill="#E2A57E" />
      <ellipse cx="158" cy="108" rx="7" ry="10" fill="#E2A57E" />
      <ellipse cx="110" cy="100" rx="48" ry="52" fill={`url(#${face})`} />
      <path
        d="M62 98 C58 52 88 40 112 42 C140 42 164 60 158 98 C152 76 136 66 110 68 C86 66 70 78 62 98 Z"
        fill="#24120F"
      />
      <path
        d="M66 112 C68 150 92 160 110 160 C128 160 152 150 154 112 C148 128 136 134 124 132 C118 128 102 128 96 132 C84 134 72 128 66 112 Z"
        fill="#2A1612"
      />
      <path d="M96 128 Q110 120 124 128 Q110 132 96 128 Z" fill="#2A1612" />
      <path d="M100 136 Q110 147 120 136 Z" fill="#8A2230" />
      <path
        d="M84 90 q8 -5 16 0 M120 90 q8 -5 16 0"
        stroke="#2A1612"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
      <ellipse cx="92" cy="104" rx="6" ry="8" fill="#2A1612" />
      <ellipse cx="128" cy="104" rx="6" ry="8" fill="#2A1612" />
      <circle cx="94" cy="101" r="2.2" fill="#FFFFFF" />
      <circle cx="130" cy="101" r="2.2" fill="#FFFFFF" />
      <path
        d="M108 110 q3 6 -1 8"
        stroke="#B07A58"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="80" cy="117" r="7" fill="#E8806E" opacity=".35" />
      <circle cx="140" cy="117" r="7" fill="#E8806E" opacity=".35" />
      <rect x="108" y="74" width="4" height="12" rx="2" fill="#C62A3C" />
      <path d="M84 70 Q110 40 136 70 Q110 60 84 70 Z" fill={g} />
      <path d="M104 60 L110 30 L116 60 Z" fill={g} />
      <circle cx="110" cy="54" r="4" fill="#C62A3C" />
      <path
        d="M86 70 L78 98 M134 70 L142 98"
        stroke="#FFF6E0"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeDasharray="0 5"
      />

      {/* bride head */}
      <rect x="240" y="138" width="20" height="20" rx="6" fill="#E2A57E" />
      {[
        [198, 114],
        [193, 122],
        [200, 128],
        [192, 104],
        [302, 114],
        [307, 122],
        [300, 128],
        [308, 104],
      ].map(([x = 0, y = 0]) => dot(x, y, 5, "#FFF8EC"))}
      <ellipse cx="250" cy="100" rx="46" ry="50" fill={`url(#${face})`} />
      <path
        d="M204 100 C200 60 226 48 250 48 C274 48 300 60 296 100 C288 76 272 66 250 70 C228 66 212 76 204 100 Z"
        fill="#24120F"
      />
      <path d="M250 50 L250 72" stroke="#E3B04B" strokeWidth="2" />
      <circle cx="250" cy="77" r="5" fill={g} />
      <circle cx="250" cy="77" r="2.4" fill="#C62A3C" />
      <circle cx="250" cy="91" r="3" fill="#C62A3C" />
      <path
        d="M224 90 q8 -5 16 0 M260 90 q8 -5 16 0"
        stroke="#2A1612"
        strokeWidth="2.4"
        fill="none"
        strokeLinecap="round"
      />
      <ellipse cx="232" cy="104" rx="6.5" ry="8.5" fill="#2A1612" />
      <ellipse cx="268" cy="104" rx="6.5" ry="8.5" fill="#2A1612" />
      <circle cx="234.5" cy="101" r="2.4" fill="#FFFFFF" />
      <circle cx="270.5" cy="101" r="2.4" fill="#FFFFFF" />
      <path
        d="M226 98 l-5 -3 M274 98 l5 -3"
        stroke="#2A1612"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M249 110 q3 6 -1 8"
        stroke="#B07A58"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="256" cy="120" r="4" fill="none" stroke="#E3B04B" strokeWidth="1.8" />
      <path d="M240 128 Q250 139 260 128 Q250 132 240 128 Z" fill="#C2283A" />
      <circle cx="222" cy="118" r="7" fill="#E8806E" opacity=".35" />
      <circle cx="278" cy="118" r="7" fill="#E8806E" opacity=".35" />
      <path d="M197 132 Q205 118 213 132 Z M287 132 Q295 118 303 132 Z" fill={g} />
      <path
        d="M199 136 L211 136 M289 136 L301 136"
        stroke="#E3B04B"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="0 4"
      />
    </svg>
  );
}
