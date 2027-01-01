import {
  SLIDE_GROUND,
  slideColors,
  tileInk,
  yearTiles,
} from "@composables/habitsYearRecap";
import type { HabitYearRecap } from "@/types/Habit.ts";

/** The size of a phone story, which is where these end up. */
const WIDTH = 1080;
const HEIGHT = 1920;
const EDGE = 96;

export interface YearImageText {
  title: string;
  figures: { value: string; label: string }[];
  ranking: { name: string; value: string; color: string }[];
  character: string | null;
}

/** As much of a name as fits, since a canvas will not cut it off by itself. */
const fitted = (ctx: CanvasRenderingContext2D, text: string, width: number) => {
  if (ctx.measureText(text).width <= width) return text;

  let end = text.length;

  while (end > 1 && ctx.measureText(`${text.slice(0, end)}…`).width > width) {
    end -= 1;
  }

  return `${text.slice(0, end).trimEnd()}…`;
};

/**
 * The last page as a picture. Drawn here rather than photographed off the page,
 * so it comes out at the same size whatever it was looked at on, and nothing
 * about the year leaves the device unless its owner sends it.
 */
export const drawYearImage = async (
  recap: HabitYearRecap,
  color: string,
  text: YearImageText,
): Promise<Blob> => {
  const font = (weight: number, size: number) =>
    `${weight} ${size}px Inter, sans-serif`;

  // A canvas does not wait for a font, it silently takes another one.
  await Promise.all(
    [500, 700, 900].map((weight) => document.fonts.load(font(weight, 40))),
  );

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;

  const ctx = canvas.getContext("2d");

  if (!ctx) throw new Error("No canvas to draw on.");

  ctx.fillStyle = SLIDE_GROUND;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // The two blobs, as circles that fade out: a canvas cannot be relied on to
  // blur anything.
  const { near, far } = slideColors(color);

  for (const { tone, x, y, reach } of [
    { tone: far, x: WIDTH * 0.95, y: HEIGHT * 0.8, reach: 1050 },
    { tone: near, x: WIDTH * 0.2, y: HEIGHT * 0.22, reach: 1150 },
  ]) {
    const clear = tone.replace("rgb(", "rgba(").replace(")", ", 0)");
    const blob = ctx.createRadialGradient(x, y, reach * 0.35, x, y, reach);
    blob.addColorStop(0, tone);
    blob.addColorStop(1, clear);
    ctx.fillStyle = blob;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  ctx.textBaseline = "alphabetic";

  ctx.fillStyle = "#fff";
  ctx.font = font(900, 104);
  ctx.fillText(fitted(ctx, text.title, WIDTH - EDGE * 2), EDGE, 250);

  if (text.character) {
    ctx.fillStyle = "rgb(255 255 255 / 0.78)";
    ctx.font = font(500, 44);
    ctx.fillText(fitted(ctx, text.character, WIDTH - EDGE * 2), EDGE, 326);
  }

  const gap = 6;
  const tile = (WIDTH - EDGE * 2 - gap * 30) / 31;
  const tilesTop = 410;

  yearTiles(recap).forEach((days, month) =>
    days.forEach((level, day) => {
      ctx.fillStyle = `rgb(255 255 255 / ${tileInk(level)})`;
      ctx.beginPath();
      ctx.roundRect(
        EDGE + day * (tile + gap),
        tilesTop + month * (tile + gap),
        tile,
        tile,
        5,
      );
      ctx.fill();
    }),
  );

  const figuresTop = tilesTop + 12 * (tile + gap) + 130;

  text.figures.forEach(({ value, label }, index) => {
    const x = EDGE + (index % 2) * ((WIDTH - EDGE * 2) / 2);
    const y = figuresTop + Math.floor(index / 2) * 190;

    ctx.fillStyle = "#fff";
    ctx.font = font(900, 92);
    ctx.fillText(value, x, y);
    ctx.fillStyle = "rgb(255 255 255 / 0.78)";
    ctx.font = font(500, 36);
    ctx.fillText(label, x, y + 52);
  });

  const listTop = figuresTop + Math.ceil(text.figures.length / 2) * 190 + 30;

  text.ranking.forEach(({ name, value, color: dot }, index) => {
    const y = listTop + index * 92;

    ctx.font = font(700, 44);
    const width = ctx.measureText(value).width;

    ctx.fillStyle = "#fff";
    ctx.textAlign = "right";
    ctx.fillText(value, WIDTH - EDGE, y);
    ctx.textAlign = "left";
    ctx.fillText(
      fitted(ctx, name, WIDTH - EDGE * 2 - width - 100),
      EDGE + 56,
      y,
    );

    ctx.fillStyle = dot;
    ctx.beginPath();
    ctx.roundRect(EDGE, y - 33, 34, 34, 8);
    ctx.fill();
    ctx.strokeStyle = "rgb(255 255 255 / 0.5)";
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  ctx.fillStyle = "rgb(255 255 255 / 0.6)";
  ctx.font = font(500, 34);
  ctx.fillText("timeofjustice.eu", EDGE, HEIGHT - 110);

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("No image."))),
      "image/png",
    ),
  );
};
