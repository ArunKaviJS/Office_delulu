import React from "react";
import type { InteractionType } from "../../types";
import { ConstellationInteraction } from "./ConstellationInteraction";
import { DecryptDocInteraction } from "./DecryptDocInteraction";
import { FullscreenScratchInteraction } from "./FullscreenScratchInteraction";
import { EnvelopeInteraction } from "./EnvelopeInteraction";
import { GiftBoxInteraction } from "./GiftBoxInteraction";
import { GoldenDoorInteraction } from "./GoldenDoorInteraction";
import { HiddenSceneInteraction } from "./HiddenSceneInteraction";
import { IceBreakerInteraction } from "./IceBreakerInteraction";
import { JingleMemoryInteraction } from "./JingleMemoryInteraction";
import { PixelSnakeInteraction } from "./PixelSnakeInteraction";
import { RetroTerminalInteraction } from "./RetroTerminalInteraction";
import { ScratchCardInteraction } from "./ScratchCardInteraction";
import { WheelInteraction } from "./WheelInteraction";

interface StageProps {
  interactionType: InteractionType;
  letter: string;
  soundEnabled: boolean;
  onComplete: () => void;
}

const INTERACTION_COMPONENTS: Record<
  InteractionType,
  React.FC<{ letter: string; soundEnabled: boolean; onComplete: () => void }>
> = {
  fullscreen_scratch: FullscreenScratchInteraction,
  scratch_card: ScratchCardInteraction,
  envelope: EnvelopeInteraction,
  hidden_scene: HiddenSceneInteraction,
  constellation: ConstellationInteraction,
  wheel: WheelInteraction,
  decrypt_doc: DecryptDocInteraction,
  gift_box: GiftBoxInteraction,
  golden_door: GoldenDoorInteraction,
  // Retro arcade collection
  retro_terminal: RetroTerminalInteraction,
  pixel_snake: PixelSnakeInteraction,
  ice_breaker: IceBreakerInteraction,
  jingle_memory: JingleMemoryInteraction,
};

export const InteractionStage: React.FC<StageProps> = ({
  interactionType,
  letter,
  soundEnabled,
  onComplete,
}) => {
  const Component = INTERACTION_COMPONENTS[interactionType] ?? FullscreenScratchInteraction;
  return <Component letter={letter} soundEnabled={soundEnabled} onComplete={onComplete} />;
};
