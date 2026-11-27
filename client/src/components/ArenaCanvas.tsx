import React, { useEffect, useRef } from "react";
import {
  ChaosRoomState,
  PerkId,
  PlayerInputPayload,
  ServerVfxEvent,
} from "../../../shared/types";
import { soundManager } from "../audio/SoundManager";
import { ArenaRenderer } from "../game/ArenaRenderer";

interface ArenaCanvasProps {
  state: ChaosRoomState | null;
  localPlayerId: string;
  vfxStream: ServerVfxEvent[][];
  offeredPerks: PerkId[];
  onSendInput: (input: PlayerInputPayload) => void;
  onDash: () => void;
  onAbility: () => void;
  onSwitchWeapon: (slot?: 0 | 1) => void;
  onInteract: () => void;
  onDropWeapon: () => void;
  onStartWave: () => void;
  onSelectPerk: (perk: PerkId) => void;
}

export const ArenaCanvas: React.FC<ArenaCanvasProps> = ({
  state,
  localPlayerId,
  vfxStream,
  offeredPerks,
  onSendInput,
  onDash,
  onAbility,
  onSwitchWeapon,
  onInteract,
  onDropWeapon,
  onStartWave,
  onSelectPerk,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ArenaRenderer | null>(null);
  const processedVfxCountRef = useRef(0);

  const stateRef = useRef(state);
  stateRef.current = state;

  const offeredPerksRef = useRef(offeredPerks);
  offeredPerksRef.current = offeredPerks;

  // Initialize PixiJS v8 Renderer
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const renderer = new ArenaRenderer(el);
    rendererRef.current = renderer;
    void renderer.init();

    return () => {
      renderer.destroy();
      rendererRef.current = null;
    };
  }, []);

  // Push authoritative state into PixiJS Renderer
  useEffect(() => {
    if (state && rendererRef.current) {
      rendererRef.current.setState(state, localPlayerId);
    }
  }, [state, localPlayerId]);

  // Forward incoming VFX batches
  useEffect(() => {
    if (!rendererRef.current) return;
    while (processedVfxCountRef.current < vfxStream.length) {
      const batch = vfxStream[processedVfxCountRef.current];
      processedVfxCountRef.current += 1;
      if (batch && batch.length > 0) {
        rendererRef.current.pushVfxEvents(batch);
      }
    }
  }, [vfxStream]);

  // Keyboard & Mouse Combat Controller
  useEffect(() => {
    const keys = new Set<string>();
    let shooting = false;
    let pointerX = window.innerWidth / 2;
    let pointerY = window.innerHeight / 2;

    const emitInput = () => {
      let mx = 0;
      let my = 0;
      if (keys.has("KeyW") || keys.has("ArrowUp")) my -= 1;
      if (keys.has("KeyS") || keys.has("ArrowDown")) my += 1;
      if (keys.has("KeyA") || keys.has("ArrowLeft")) mx -= 1;
      if (keys.has("KeyD") || keys.has("ArrowRight")) mx += 1;

      const angle = rendererRef.current
        ? rendererRef.current.updatePointerScreen(pointerX, pointerY)
        : 0;

      onSendInput({
        moveX: mx,
        moveY: my,
        angle,
        shooting,
      });
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      keys.add(e.code);

      if (e.repeat) return;

      const perks = offeredPerksRef.current;
      const curState = stateRef.current;

      // Number hotkeys select Perks during Intermission modal, otherwise switch weapon slots
      if (
        perks.length > 0 &&
        curState?.status === "wave_intermission" &&
        (e.code === "Digit1" || e.code === "Digit2" || e.code === "Digit3")
      ) {
        const idx =
          e.code === "Digit1" ? 0 : e.code === "Digit2" ? 1 : 2;
        if (perks[idx]) {
          soundManager.play("pickup", 10);
          onSelectPerk(perks[idx]);
        }
        return;
      }

      switch (e.code) {
        case "Space":
          e.preventDefault();
          soundManager.play("dash", 80);
          onDash();
          break;
        case "KeyE":
          soundManager.play("ability", 80);
          onAbility();
          break;
        case "KeyQ":
          onSwitchWeapon();
          break;
        case "Digit1":
          onSwitchWeapon(0);
          break;
        case "Digit2":
          onSwitchWeapon(1);
          break;
        case "KeyF":
          onInteract();
          break;
        case "KeyG":
          onDropWeapon();
          break;
        case "Enter":
          if (curState?.status === "waiting") {
            soundManager.play("wave", 10);
            onStartWave();
          }
          break;
      }

      emitInput();
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
      emitInput();
    };

    const handleMouseMove = (e: MouseEvent) => {
      pointerX = e.clientX;
      pointerY = e.clientY;
      if (rendererRef.current) {
        rendererRef.current.updatePointerScreen(pointerX, pointerY);
      }
    };

    const handleMouseDown = (e: MouseEvent) => {
      // Ignore clicks on HUD buttons
      if ((e.target as HTMLElement)?.closest("button")) return;

      soundManager.init();
      pointerX = e.clientX;
      pointerY = e.clientY;

      if (e.button === 0) {
        shooting = true;
        emitInput();
      } else if (e.button === 2) {
        e.preventDefault();
        soundManager.play("ability", 80);
        onAbility();
      }
    };

    const handleMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        shooting = false;
        emitInput();
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const handleBlur = () => {
      keys.clear();
      shooting = false;
      emitInput();
    };

    const interval = window.setInterval(emitInput, 45);

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("contextmenu", handleContextMenu);
    window.addEventListener("blur", handleBlur);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("contextmenu", handleContextMenu);
      window.removeEventListener("blur", handleBlur);
    };
  }, [
    onSendInput,
    onDash,
    onAbility,
    onSwitchWeapon,
    onInteract,
    onDropWeapon,
    onStartWave,
    onSelectPerk,
  ]);

  return (
    <div
      ref={hostRef}
      className="fixed inset-0 w-screen h-screen bg-slate-950 cursor-none z-0"
    />
  );
};
