import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const merge = extendTailwindMerge({
  extend: {
    theme: {
      leading: ['control'],
      radius: ['control'],
      spacing: ['row'],
      text: ['caption', 'control'],
    },
  },
});

export function cn(...classes: ClassValue[]) {
  return merge(clsx(classes));
}
