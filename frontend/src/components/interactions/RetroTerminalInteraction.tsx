import React, { useEffect, useRef, useState } from "react";
import { TerminalSquare } from "lucide-react";
import { playChip } from "../../utils/sound";
import { glyphAscii } from "../../utils/pixelFont";
import { haptic, HAPTIC, prefersReducedMotion } from "../../utils/haptics";
import { RetroCabinet } from "./retro/RetroCabinet";
import type { InteractionProps } from "./ScratchCardInteraction";

/**
 * "North Pole Mainframe" — a green-phosphor 1980s terminal. Players explore a
 * tiny fake filesystem, find the password hint, and run `decrypt clue.enc`.
 * Supports history (↑/↓), Tab completion and a pile of hidden commands for
 * the curious.
 */

type Line = { text: string; kind?: "in" | "out" | "err" | "ok" | "art" };

const PASSWORD = "hohoho";
const FILES = ["readme.txt", "clue.enc", "naughty_list.txt"];
const HIDDEN = [".secret", ".bash_history"];
const COMMANDS = ["help", "ls", "cat", "decrypt", "whoami", "date", "clear", "history", "echo", "sudo", "fortune", "uptime", "exit"];

const BOOT: string[] = [
  "NPOS BIOS v1.225  (C) 1985 NORTH POLE SYSTEMS",
  "CPU: SLEIGH-8 @ 4.77 MHz ...... OK",
  "MEMORY TEST: 640K ............. OK",
  "MOUNTING /dev/chimney ......... OK",
  "LOADING ELF.SYS ............... OK",
  "",
  "WELCOME, TRAINEE ELF. A CLUE HAS BEEN ENCRYPTED FOR YOU.",
  "TYPE 'help' TO BEGIN.",
];

const FORTUNES = [
  "A bug found in December is a feature in January.",
  "The best test case is the one Santa didn't write.",
  "Ship it. The reindeer believe in you.",
  "There are 10 kinds of elves: those who read binary, and those who don't.",
];

export const RetroTerminalInteraction: React.FC<InteractionProps> = ({ letter, soundEnabled, onComplete }) => {
  const [lines, setLines] = useState<Line[]>([]);
  const [booted, setBooted] = useState(false);
  const [input, setInput] = useState("");
  const [awaitingPassword, setAwaitingPassword] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const [done, setDone] = useState(false);
  const doneRef = useRef(false);
  const screenRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const timers = useRef<number[]>([]);

  const push = (...ls: Line[]) => setLines((prev) => [...prev, ...ls]);

  // Boot sequence typed out line by line
  useEffect(() => {
    const fast = prefersReducedMotion();
    playChip(soundEnabled, "boot");
    BOOT.forEach((text, i) => {
      timers.current.push(
        window.setTimeout(() => {
          push({ text, kind: i < 5 ? "out" : "ok" });
          if (i === BOOT.length - 1) setBooted(true);
        }, fast ? 0 : 140 * i + 200)
      );
    });
    return () => timers.current.forEach((t) => clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    screenRef.current?.scrollTo?.({ top: screenRef.current.scrollHeight });
  }, [lines]);

  // Desktop: focus the prompt once booted (skip on touch so the keyboard doesn't pop up)
  useEffect(() => {
    if (booted && window.matchMedia?.("(pointer: fine)").matches) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [booted, awaitingPassword]);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setDone(true);
    setAwaitingPassword(false);
    push(
      { text: "PASSWORD ACCEPTED. DECRYPTING clue.enc ...", kind: "ok" },
      { text: "[████████████████████] 100%", kind: "ok" },
      { text: glyphAscii(letter), kind: "art" },
      { text: `YOUR CLUE LETTER IS: ${letter}`, kind: "ok" },
      { text: "Remember it. Tell no one... until the gathering.", kind: "out" }
    );
    playChip(soundEnabled, "win");
    haptic(HAPTIC.success);
    onComplete();
  };

  const run = (raw: string) => {
    const cmdline = raw.trim();
    if (awaitingPassword) {
      push({ text: "Password: " + "*".repeat(cmdline.length), kind: "in" });
      if (cmdline.toLowerCase() === PASSWORD) {
        finish();
      } else {
        setAwaitingPassword(false);
        push({ text: "ACCESS DENIED. Hint lives in readme.txt", kind: "err" });
        playChip(soundEnabled, "hurt");
        haptic(HAPTIC.fail);
      }
      return;
    }

    push({ text: `elf@northpole:~$ ${cmdline}`, kind: "in" });
    if (!cmdline) return;
    setHistory((h) => [...h, cmdline]);
    setHistIdx(-1);
    playChip(soundEnabled, "blip");

    const [cmd, ...args] = cmdline.split(/\s+/);
    const arg = args.join(" ");
    switch (cmd.toLowerCase()) {
      case "help":
        push(
          { text: "AVAILABLE COMMANDS:" },
          { text: "  ls [-a]          list files" },
          { text: "  cat <file>       print a file" },
          { text: "  decrypt <file>   decrypt an encrypted file" },
          { text: "  whoami | date | history | clear" },
          { text: "  ...and a few the manual doesn't mention." }
        );
        break;
      case "ls":
        push({ text: (args.includes("-a") || args.includes("-la") ? [...HIDDEN, ...FILES] : FILES).join("    ") });
        break;
      case "cat":
        if (arg === "readme.txt") {
          push(
            { text: "TO: trainee elf" },
            { text: "Your clue is in clue.enc. Run: decrypt clue.enc" },
            { text: "The password is what Santa says, three times, all lowercase, no spaces." }
          );
        } else if (arg === "naughty_list.txt") {
          push({ text: "PERMISSION DENIED: you might be on it.", kind: "err" });
        } else if (arg === ".secret") {
          push(
            { text: "Old arcades hid things behind a famous cheat code:" },
            { text: "  ↑ ↑ ↓ ↓ ← → ← → B A" },
            { text: "Try it on this page. Outside the terminal." }
          );
        } else if (arg === ".bash_history") {
          push({ text: "cd /chimney\nsudo make me a sandwich\nrm -rf /coal" });
        } else if (arg === "clue.enc") {
          push({ text: "Ŧ☃ʘ✶∆≋✦ ... binary gibberish. Try 'decrypt'.", kind: "err" });
        } else {
          push({ text: `cat: ${arg || "?"}: No such file`, kind: "err" });
        }
        break;
      case "decrypt":
        if (arg === "clue.enc") {
          setAwaitingPassword(true);
          push({ text: "ENTER PASSWORD:" });
        } else {
          push({ text: "usage: decrypt clue.enc", kind: "err" });
        }
        break;
      case "whoami":
        push({ text: "elf_trainee (uid=1225, gid=12 'helpers')" });
        break;
      case "date":
        push({ text: new Date().toUTCString() + "   — sleigh departure imminent" });
        break;
      case "uptime":
        push({ text: "up 364 days, 23:59, load average: 🎁 🎁 🎁" });
        break;
      case "history":
        push(...history.map((h, i) => ({ text: `  ${i + 1}  ${h}` })));
        break;
      case "echo":
        push({ text: arg });
        break;
      case "fortune":
        push({ text: FORTUNES[Math.floor(Math.random() * FORTUNES.length)] });
        break;
      case "sudo":
        push({ text: "elf is not in the sudoers file. This incident will be reported to Santa.", kind: "err" });
        break;
      case "exit":
        push({ text: "There is no exit. Only Christmas." });
        break;
      case "clear":
        setLines([]);
        break;
      case "hohoho":
        push({ text: "Close! But Santa wants you to use it as a password.", kind: "ok" });
        break;
      default:
        push({ text: `${cmd}: command not found. Try 'help'.`, kind: "err" });
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      run(input);
      setInput("");
    } else if (e.key === "ArrowUp" && history.length) {
      e.preventDefault();
      const idx = histIdx < 0 ? history.length - 1 : Math.max(0, histIdx - 1);
      setHistIdx(idx);
      setInput(history[idx]);
    } else if (e.key === "ArrowDown" && histIdx >= 0) {
      e.preventDefault();
      const idx = histIdx + 1;
      if (idx >= history.length) {
        setHistIdx(-1);
        setInput("");
      } else {
        setHistIdx(idx);
        setInput(history[idx]);
      }
    } else if (e.key === "Tab") {
      e.preventDefault();
      const parts = input.split(" ");
      const last = parts[parts.length - 1];
      const pool = parts.length === 1 ? COMMANDS : [...FILES, ...HIDDEN];
      const match = pool.find((p) => p.startsWith(last) && last.length > 0);
      if (match) {
        parts[parts.length - 1] = match;
        setInput(parts.join(" "));
      }
    } else if (e.key.length === 1) {
      playChip(soundEnabled, "type");
    }
  };

  return (
    <div style={{ textAlign: "center" }}>
      <p style={{ color: "var(--muted)", marginBottom: 14 }}>
        A 1985 North Pole mainframe is holding your clue hostage. Poke around — real commands work.
      </p>
      <RetroCabinet marquee="NORTH POLE MAINFRAME" tone="green" wide>
        <div
          ref={screenRef}
          className="terminal-screen"
          onClick={() => inputRef.current?.focus()}
          role="log"
          aria-live="polite"
          aria-label="Terminal output"
        >
          {lines.map((l, i) => (
            <pre key={i} className={`term-line term-${l.kind ?? "out"}`}>
              {l.text}
            </pre>
          ))}
          {booted && !done && (
            <label className="term-prompt">
              <span>{awaitingPassword ? "Password:" : "elf@northpole:~$"}</span>
              <input
                ref={inputRef}
                className="term-input"
                type={awaitingPassword ? "password" : "text"}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                aria-label="Terminal command input"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
              />
            </label>
          )}
        </div>
      </RetroCabinet>
      <div style={{ marginTop: 16, display: "flex", justifyContent: "center" }}>
        <span className={`badge ${done ? "badge-success" : "badge-gold"}`}>
          <TerminalSquare size={13} />
          {done ? "Mainframe Cracked" : "Stuck? Type help — and read every file."}
        </span>
      </div>
    </div>
  );
};
