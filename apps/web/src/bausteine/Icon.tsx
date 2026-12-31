const PATHS = {
  start: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  bibliothek: 'M4 20v-6M9.3 20V8M14.7 20v-9M20 20V4',
  fahrten: 'M5 6h.1M5 12h.1M5 18h.1M9.5 6H20M9.5 12H20M9.5 18H20',
  geraete: 'M7 7.5l10 9L12 21V3l5 4.5-10 9',
  profil: 'M12 4a4 4 0 100 8 4 4 0 000-8M4.5 20.500c1-4 4-5.500 7.500-5.500s6.500 1.500 7.500 5.500',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  zurueck: 'M14.500 5l-7 7 7 7',
  achtung: 'M12 3a9 9 0 100 18 9 9 0 000-18M12 7v6M12 16.800v.1',
  haken: 'M5 12.500l4.500 4.500L19 7.500',
  suche: 'M11 4.500a6.500 6.500 0 100 13 6.500 6.500 0 000-13M16 16l4.500 4.500',
  laden: 'M12 4v11M7 10.500l5 5 5-5M5 20h14',
  mikrofon: 'M12 3a3 3 0 00-3 3v5a3 3 0 006 0V6a3 3 0 00-3-3M5.500 11a6.500 6.500 0 0013 0M12 17.500V21',
  stern: 'M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900-4.300-4.100 5.900-.8z',
  pause: 'M8 5v14M16 5v14',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 24, stroke = 2, filled = false }: { name: IconName; size?: number; stroke?: number; filled?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
