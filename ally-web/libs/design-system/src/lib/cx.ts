import { clsx, type ClassValue } from "clsx";

/** Joins class names. Internal to the library: components never accept a `className` from screens. */
export const cx = (...inputs: ClassValue[]): string => clsx(inputs);
