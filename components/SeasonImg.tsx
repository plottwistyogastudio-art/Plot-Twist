"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { seasonTheme, type Theme } from "@/lib/season";

// Shows the Santa hat picture at Christmas, the party hat picture at New Year, otherwise the normal one.
// Starts on the normal image so the server and browser agree, then swaps after load.
export default function SeasonImg({
  src, xmasSrc, nySrc, alt, width, height, priority, plain,
}: { src: string; xmasSrc: string; nySrc: string; alt: string; width: number; height: number; priority?: boolean; plain?: boolean }) {
  const [theme, setTheme] = useState<Theme>(null);
  useEffect(() => setTheme(seasonTheme()), []);
  const s = theme === "xmas" ? xmasSrc : theme === "ny" ? nySrc : src;
  if (plain) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={s} alt={alt} width={width} height={height} />;
  }
  return <Image src={s} alt={alt} width={width} height={height} priority={priority} />;
}
