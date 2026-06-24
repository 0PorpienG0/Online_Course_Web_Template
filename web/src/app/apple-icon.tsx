import { ImageResponse } from "next/og";

// apple-icon — the iOS home-screen icon. iOS ignores the manifest's SVG icons
// and requires a PNG, which this route generates (Next wires the
// <link rel="apple-touch-icon"> automatically).
//
// Full-bleed black square with no transparency: iOS rounds the corners itself,
// so we must NOT pre-round or leave transparent edges (they'd render black/odd).
// The mark is the same white "play" glyph inside a hairline ring as icon.svg,
// drawn with border tricks (satori-safe — it renders divs, not SVG paths).

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#000000",
        }}
      >
        {/* hairline ring */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 120,
            height: 120,
            borderRadius: 60,
            border: "4px solid rgba(255,255,255,0.4)",
          }}
        >
          {/* play triangle (border trick), nudged right for optical centring */}
          <div
            style={{
              width: 0,
              height: 0,
              borderTop: "26px solid transparent",
              borderBottom: "26px solid transparent",
              borderLeft: "42px solid #ffffff",
              marginLeft: 8,
            }}
          />
        </div>
      </div>
    ),
    { ...size },
  );
}
