"use client";

// Hero film (14/12/2026): blocks of light that stream out of a center line in perspective,
// motion reference chosen by the team (an abstract GIF of light shards), drawn here in canvas
// with the DAMMA wine. Read as: data blocks flowing into one record. Written for DAMMA.
//
// `progress` (0 to 1, from the scroll) speeds the stream up and, at the end, pulls every block
// into a single bright line: the report becoming one hash on Solana.

import { useEffect, useRef, type RefObject } from "react";

type Shard = { side: 1 | -1; y: number; z: number; len: number; h: number; hue: number; tall: boolean };

const COUNT = 200;
// Scroll points where the text changes (keep in sync with HeroStory): the light swells there.
const BEATS = [0.08, 0.32, 0.42, 0.52, 0.71];
// Wine light on a warm black: deep wine, bright wine, paper white at the core.
const COLORS = ["127,23,29", "192,40,63", "232,92,110", "246,233,223"];

function spawn(far: boolean): Shard {
  const tall = Math.random() < 0.18; // a few vertical slivers, like the columns in the reference
  return {
    side: Math.random() < 0.5 ? -1 : 1,
    // Gaussian-ish spread around the horizon, so the band is thick in the middle.
    y: (Math.random() + Math.random() + Math.random() - 1.5) * (tall ? 0.9 : 0.55),
    z: far ? 1 + Math.random() * 3 : Math.random() * 4 + 0.05,
    len: 0.15 + Math.random() * 0.9,
    h: tall ? 0.25 + Math.random() * 0.6 : 0.015 + Math.random() * 0.09,
    hue: Math.random(),
    tall,
  };
}

export function LightTunnel({
  progress,
  className = "",
  still = false,
}: {
  progress: RefObject<number>;
  className?: string;
  /** Reduced motion: draw one settled frame and stop. */
  still?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;

    const shards = Array.from({ length: COUNT }, () => spawn(false));
    let w = 0;
    let h = 0;
    let raf = 0;
    let visible = true;
    let last = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = el.clientWidth;
      h = el.clientHeight;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#0c0809";
      ctx.fillRect(0, 0, w, h);
    };

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const p = progress.current ?? 0;
      // Converge only in the last part of the scroll.
      // Starts as the word pairs leave (HeroStory: words out at 0.68), so the light takes over.
      const squeeze = Math.min(Math.max((p - 0.68) / 0.24, 0), 1);
      // Rhythm (15/12): a slow drift while text is on screen, and a short swell of light on
      // each beat of the text: title splitting, each word pair coming in, the words leaving.
      const pulse = Math.max(...BEATS.map((b) => Math.exp(-(((p - b) / 0.035) ** 2))));
      // x1.5 (15/12 20h): same rhythm, a bit livelier.
      const speed = 1.5 * (0.12 + pulse * 0.55 + squeeze * 0.35);

      // Trails: paint the background with low alpha instead of clearing (motion blur).
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = `rgba(12,8,9,${0.12 - squeeze * 0.04})`;
      ctx.fillRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const f = Math.min(w, h * 1.6) * 0.22; // focal length in pixels
      ctx.globalCompositeOperation = "lighter";

      for (const s of shards) {
        s.z -= dt * speed * (0.6 + s.len * 0.5);
        if (s.z <= 0.05) Object.assign(s, spawn(true));

        const near = s.z;
        const far = s.z + s.len;
        const x1 = cx + (s.side * f * 0.35) / far;
        const x2 = cx + (s.side * f * 0.35) / near;
        const yWorld = s.y * (1 - squeeze * 0.97);
        const yc = cy + (yWorld * f) / near;
        const hh = Math.min(Math.max((s.h * f * (1 - squeeze * 0.85)) / near, 0.6), h * 0.18);
        if (Math.abs(x1 - cx) > w / 2 + 50) continue; // whole streak already past the edge

        // Low alpha so overlapping layers add up to light instead of burning to flat white.
        const alpha = Math.min(0.5, 0.45 / (near + 0.4)) * (0.3 + s.hue * 0.45) * (0.75 + pulse * 0.45);
        const color = COLORS[Math.min(COLORS.length - 1, Math.floor((1 - Math.min(near / 4, 1)) * (COLORS.length - 0.01) * (0.6 + s.hue * 0.4)))];
        const left = Math.min(x1, x2);
        const width = Math.abs(x2 - x1);
        if (s.tall) {
          ctx.fillStyle = `rgba(${color},${alpha * 0.35})`;
          ctx.fillRect(left, yc - hh / 2, Math.max(width * 0.12, 1), hh);
        } else {
          ctx.fillStyle = `rgba(${color},${alpha})`;
          ctx.fillRect(left, yc - hh / 2, width, hh);
        }
      }

      // The core line: grows as the blocks converge (the hash being written).
      if (squeeze > 0) {
        const g = ctx.createLinearGradient(0, cy, w, cy);
        g.addColorStop(0, "rgba(192,40,63,0)");
        g.addColorStop(0.5, `rgba(246,233,223,${0.85 * squeeze})`);
        g.addColorStop(1, "rgba(192,40,63,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, cy - 1, w, 2);
      }

      if (!still && visible) raf = requestAnimationFrame(frame);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    if (still) {
      // Settle a few frames so the still is not empty, then stop.
      for (let i = 0; i < 40; i++) frame(last + 16 * (i + 1));
    } else {
      raf = requestAnimationFrame(frame);
    }

    // Pause when the film is off screen.
    const io = new IntersectionObserver(([entry]) => {
      const was = visible;
      visible = entry.isIntersecting;
      if (visible && !was && !still) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    });
    io.observe(el);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, [progress, still]);

  return <canvas ref={canvas} aria-hidden className={className} />;
}
