import React from "react";

/**
 * Arcade-cabinet chrome shared by the retro mini-games: marquee, CRT glass
 * (scanlines + vignette + phosphor glow + flicker), and a HUD strip.
 */
interface CabinetProps {
  marquee: string;
  hud?: React.ReactNode;
  children: React.ReactNode;
  tone?: "green" | "amber" | "ice";
  wide?: boolean;
  footer?: React.ReactNode;
}

export const RetroCabinet: React.FC<CabinetProps> = ({ marquee, hud, children, tone = "green", footer, wide }) => (
  <div className={`retro-cabinet retro-tone-${tone}${wide ? " retro-wide" : ""}`}>
    <div className="retro-marquee" aria-hidden="true">
      <span>{marquee}</span>
    </div>
    {hud && <div className="retro-hud">{hud}</div>}
    <div className="crt-screen">
      <div className="crt-content">{children}</div>
      <div className="crt-scanlines" aria-hidden="true" />
      <div className="crt-vignette" aria-hidden="true" />
    </div>
    {footer && <div className="retro-footer">{footer}</div>}
  </div>
);

/** On-screen D-pad for touch devices (also keyboard accessible). */
export const DPad: React.FC<{ onDir: (d: "up" | "down" | "left" | "right") => void; disabled?: boolean }> = ({
  onDir,
  disabled,
}) => (
  <div className="retro-dpad" role="group" aria-label="Direction pad">
    <button type="button" className="dpad-up" aria-label="Steer up" disabled={disabled} onClick={() => onDir("up")}>
      ▲
    </button>
    <button type="button" className="dpad-left" aria-label="Steer left" disabled={disabled} onClick={() => onDir("left")}>
      ◀
    </button>
    <button type="button" className="dpad-right" aria-label="Steer right" disabled={disabled} onClick={() => onDir("right")}>
      ▶
    </button>
    <button type="button" className="dpad-down" aria-label="Steer down" disabled={disabled} onClick={() => onDir("down")}>
      ▼
    </button>
  </div>
);
