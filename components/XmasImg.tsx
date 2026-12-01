"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { xmasOn } from "@/lib/season";

// Shows `xmasSrc` (the Santa hat version) during the Christmas season, otherwise `src`.
// Starts on the normal image so the server and browser agree, then swaps after load.
export default function XmasImg({
  src, xmasSrc, alt, width, height, priority, plain,
}: { src: string; xmasSrc: string; alt: string; width: number; height: number; priority?: boolean; plain?: boolean }) {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(xmasOn()), []);
  const s = on ? xmasSrc : src;
  if (plain) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={s} alt={alt} width={width} height={height} />;
  }
  return <Image src={s} alt={alt} width={width} height={height} priority={priority} />;
}
