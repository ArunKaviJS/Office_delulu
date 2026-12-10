import React from "react";
import { Volume2, VolumeX } from "lucide-react";

interface Props {
  enabled: boolean;
  onToggle: () => void;
}

export const SoundToggle: React.FC<Props> = ({ enabled, onToggle }) => (
  <button
    type="button"
    className="btn btn-ghost btn-sm"
    onClick={onToggle}
    aria-pressed={enabled}
    aria-label={enabled ? "Mute festive sound effects" : "Enable festive sound effects"}
    title={enabled ? "Sound On (click to mute)" : "Sound Muted (click to enable)"}
  >
    {enabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
    <span>{enabled ? "Sound On" : "Sound Muted"}</span>
  </button>
);
