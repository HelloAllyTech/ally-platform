import { memo } from "react";

import { motion, type Variants } from "framer-motion";

const BAR_COUNT = 3;
const STAGGER_SECONDS = 0.1;

const bar: Variants = {
  speaking: (index: number) => ({
    height: ["4px", "12px", "4px"],
    transition: {
      duration: 1,
      repeat: Infinity,
      repeatType: "reverse",
      delay: index * STAGGER_SECONDS,
      ease: "easeInOut",
    },
  }),
  quiet: { height: "3px", transition: { duration: 0.3, ease: "easeOut" } },
};

/** Three small bars that dance while someone speaks and settle flat when they stop. */
export const SpeakingBars = memo(({ speaking }: { speaking: boolean }) => {
  return (
    <div aria-hidden className="flex h-4 w-4 items-center justify-center gap-[3px]">
      {Array.from({ length: BAR_COUNT }, (_, index) => (
        <motion.div
          key={index}
          className="w-[3px] rounded-ds-full bg-ds-immersive-ink"
          custom={index}
          variants={bar}
          initial="quiet"
          animate={speaking ? "speaking" : "quiet"}
        />
      ))}
    </div>
  );
});
