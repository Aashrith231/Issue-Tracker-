import { memo } from 'react'

// A fixed seed keeps the forest still as scans update the dashboard.
function forest(
  seed: number,
  start: number,
  end: number,
  spacing: number,
  height: number,
  slope: (x: number) => number,
) {
  let state = seed
  function random() {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
  const trees = []
  for (let x = start; x < end; x += spacing * (0.45 + random())) {
    const h = height * (0.22 + random() ** 2)
    const width = h * (0.24 + random() * 0.19)
    trees.push(
      <use
        key={x}
        href="#fir"
        transform={`translate(${x} ${slope(x) + 2}) scale(${width / 24} ${h / 80})`}
      />,
    )
  }
  return trees
}

export const Landscape = memo(function Landscape() {
  return (
    <svg className="landscape" viewBox="0 0 1040 224" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#c9e5df" />
          <stop offset=".65" stopColor="#f6eed4" />
          <stop offset="1" stopColor="#f5e4bc" />
        </linearGradient>
        <linearGradient id="fog" x2="0" y2="1">
          <stop stopColor="#78aaa2" />
          <stop offset="1" stopColor="#c8dcca" />
        </linearGradient>
        <linearGradient id="haze" x2="0" y2="1">
          <stop stopColor="#43847e" />
          <stop offset="1" stopColor="#91b7a2" />
        </linearGradient>
        <path
          id="fir"
          d="M-1 1v-10l-12 3 4-5-3 1 6-10-5 2 6-9-5 2 6-11-4 2 5-10-4 1 5-10-3 1 4-14 1-14 2 17 3 10-3-1 5 11-4-1 6 11-4-2 6 12-5-3 5 10-4-1 6 10-12-3V1Z"
        />
        <filter id="paper" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".72" numOctaves="3" stitchTiles="stitch" />
        </filter>
      </defs>
      <path fill="url(#sky)" d="M0 0h1040v224H0z" />
      <circle cx="658" cy="96" r="54" fill="#ffcb81" />
      <g fill="#fff9e7" opacity=".72">
        <path d="M416 55q24-4 40-3 8-5 17-2 12-9 27-1 19 0 29 5l31 2Z" />
        <path d="M558 87q18-3 37-3 5-5 19-4 15-8 33 3l60 4Z" />
        <path d="M844 39q30-2 44-5 11-6 26-3 14-9 26 1l15 2 40 5Z" />
      </g>
      <path
        fill="#b1cbc0"
        d="M0 159 239 120 279 131 311 111 342 119 411 87 425 90 451 81 486 96 521 86 556 103 570 102 591 114 629 125 667 111 701 88 719 91 747 76 797 97 827 87 866 90 924 67 936 73 978 47 1003 58 1040 50V224H0Z"
      />
      <path
        fill="#fbf3d9"
        opacity=".85"
        d="M367 108 411 87 425 90 451 81 486 96 450 87 457 96 430 90 404 106 414 93ZM668 111 701 88 719 91 747 76 773 88 744 82 732 95 719 94 706 97 701 94ZM924 67 936 73 978 47 1003 58 1040 50 1003 64 981 53 986 62 968 56 950 74Z"
      />
      <path
        fill="url(#fog)"
        d="M0 168 218 139 298 114 368 142 398 135 427 120 449 116 499 99 514 102 538 115 552 116 601 135 638 140 689 120 712 113 728 104 757 115 823 104 868 114 924 92 951 90 994 72 1040 66V224H0Z"
      />
      <path fill="#ebebd1" opacity=".56" d="m391 137 50-15 57-23-31 24 4-9-28 14Zm175 11 133-4-72 8Z" />
      <g fill="none" stroke="#345e57" strokeWidth="1.65" strokeLinecap="round">
        <path d="M560 47q7-1 11 4 3-6 11-7M532 67q5-1 8 3 2-4 7-5M589 63q4 0 6 3 1-4 6-4" />
      </g>
      <g fill="url(#haze)">
        <path d="M0 176 300 131 380 137 455 148 508 144 565 157 639 171 734 138 768 141 811 119 919 135 1040 92V224H0Z" />
      </g>
      <path d="M418 166q137 0 194 10l76 2-39 5-107 1 37 4-53 11Z" fill="#e5e5c9" />
      <g fill="#477f74">
        <path d="M0 145 325 145 445 155 598 200 766 149 1040 175V224H0Z" />
        {forest(134, 375, 604, 3, 19, (x) => 155 + (x - 445) * 0.29)}
        {forest(354, 598, 770, 2.5, 16, (x) => 200 - (x - 598) * 0.3)}
      </g>
      <g fill="#255f56">
        <path d="M670 224 742 182 814 158 877 159 951 125 1040 90V224Z" />
        {forest(12, 889, 1048, 4.3, 41, (x) => 157 - (x - 889) * 0.418)}
      </g>
      <g fill="none" stroke="#317c70" strokeWidth="1.5" opacity=".78" strokeLinecap="round">
        {[9, 16, 24].map((r) => (
          <path
            key={r}
            d={`M${804 - r * 0.72} ${43 - r * 0.7}a${r} ${r} 0 0 0 0 ${r * 1.4}M${804 + r * 0.72} ${43 - r * 0.7}a${r} ${r} 0 0 1 0 ${r * 1.4}`}
          />
        ))}
      </g>
      <g stroke="#143e3c" fill="none" strokeLinejoin="round">
        <path d="M804 43v32m-9-10h18m-14-6h10" strokeWidth="2.2" />
        <circle cx="804" cy="43" r="3.6" fill="#f56e3c" stroke="none" />
        <path strokeWidth="4" d="m786 101-12 64m48-64 12 64m-29-64-2 60" />
        <path
          strokeWidth="2.2"
          d="m784 107 45 30h-49l43-30m-44 31 49 24m-54 3 54-28m-43-32 18 32 19-32m-42 32 23 24 26-24"
        />
        <path
          strokeWidth="2"
          d="M784 110 754 133h42l-29 25h27m-16-48-27 20v5m8-2v-6m5 6v-10m6 10v-14m6 14v-19"
        />
        <path d="M781 78h46v23h-46z" fill="#f8c578" strokeWidth="3" />
        <path d="M786 78v14m8-14v14m9-14v14m8-14v14m8-14v14" strokeWidth="2.4" />
        <path fill="#1b4843" d="M781 92h46v10h-46zM772 78l31-12 32 12Z" />
        <path fill="#eb7642" stroke="none" d="M774 76 804 65l29 11-29-6Z" />
        <path d="M771 91v11h66V91Zm5 0v11m56-11v11M768 103h72" strokeWidth="2" />
      </g>
      <g fill="#164c44">
        <path d="M506 224 573 204 632 199 684 180 732 174 768 157 811 153 843 159 884 178 935 189 1040 147V224Z" />
        {forest(102, 566, 757, 4.2, 34, (x) => 207 - (x - 566) * 0.23)}
        {forest(106, 850, 955, 4.1, 39, (x) => 167 + (x - 850) * 0.31)}
        {forest(193, 936, 1046, 6, 66, (x) => 186 - (x - 936) * 0.41)}
      </g>
      <path
        d="M604 223 717 183 771 166 753 183 798 168 777 186 830 174 800 194 870 186 941 222Z"
        fill="#286054"
      />
      <g fill="#0b3935">
        <path d="M599 224q124-14 200-26t141-15l100-40v81Z" />
        {forest(122, 682, 964, 6, 39, (x) => 224 - (x - 682) * 0.14)}
        {forest(186, 900, 1050, 8, 87, (x) => 207 - (x - 900) * 0.42)}
        <use href="#fir" transform="translate(963 214) scale(1.72 1.58)" />
        <use href="#fir" transform="translate(1015 179) scale(2.25 1.96)" />
        <use href="#fir" transform="translate(718 197) scale(1.23 1.13)" />
        <use href="#fir" transform="translate(748 194) scale(.75 .82)" />
      </g>
      <path d="M0 0h1040v224H0z" filter="url(#paper)" opacity=".12" style={{ mixBlendMode: 'multiply' }} />
    </svg>
  )
})
