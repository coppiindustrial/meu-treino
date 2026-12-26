import type { ReactNode } from 'react';

const PATHS: Record<string, ReactNode> = {
  home: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
    </>
  ),
  dumbbell: <path d="M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11" />,
  // Kettlebell em duas cores: traço na cor do ícone e o corpo com a mesma cor bem clarinha (começo do Treino livre).
  kettlebell: (
    <>
      <path d="M8.6 9.5V7.2a3.4 3.4 0 0 1 6.8 0v2.3" />
      <path d="M8.54 20.5h6.92a6.5 6.5 0 1 0-6.92 0z" fill="currentColor" fillOpacity={0.22} />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  chart: (
    <>
      <path d="M3 17l6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" />
    </>
  ),
  back: <path d="M15 6l-6 6 6 6" />,
  arrowLeft: <path d="M19 12H5M11 6l-6 6 6 6" />,
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  phone: <path d="M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2" />,
  vibrate: <path d="M8.5 4h7v16h-7zM5 8v8M19 8v8M2 10v4M22 10v4" />,
  ruler: <path d="M3 15.5 15.5 3 21 8.5 8.5 21zM7 12l2 2M10 9l2 2M13 6l2 2" />,
  next: <path d="M9 6l6 6-6 6" />,
  down: <path d="M6 9l6 6 6-6" />,
  updown: <path d="M8 9.5l4-4 4 4M8 14.5l4 4 4-4" />,
  up: <path d="M6 15l6-6 6 6" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  note: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="M21 16l-5-5-9 9" />
    </>
  ),
  // Foto com um "+": adicionar foto (traço fino, mais leve que a câmera).
  photoAdd: (
    <>
      <path d="M20 12.5V17a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h5.5" />
      <path d="M4.5 16.5l4-4 3 3 2-2 5.5 5" />
      <path d="M18 3v6M15 6h6" />
    </>
  ),
  // Fita métrica: o rolo e a ponta puxada.
  tape: (
    <>
      <circle cx="9" cy="12" r="6" />
      <circle cx="9" cy="12" r="1.6" />
      <path d="M15 12h6v4h-6" />
    </>
  ),
  pause: <path d="M8 5v14M16 5v14" />,
  play: <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none" />,
  skip: (
    <>
      <path d="M5.5 5.5v13l10-6.5z" fill="currentColor" stroke="none" />
      <path d="M18.5 5.5v13" />
    </>
  ),
  playCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 8.5l5 3.5-5 3.5z" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  bolt: <path d="M13 2.5L5 13.5h6.5L11 21.5l8-11h-6.5z" />,
  timer: (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2M9 2h6" />
    </>
  ),
  // Troféu dourado com cores próprias (não segue a cor do texto): taça com alças, brilho, pé e base marrom.
  trophy: (
    <>
      <path d="M6.5 1.79H4.6a2.06 2.06 0 0 0-2.06 2.06V6.4a3.96 4 0 0 0 3.96 4M17.5 1.79h1.9a2.06 2.06 0 0 1 2.06 2.06V6.4a3.96 4 0 0 1-3.96 4" stroke="#ffb902" strokeWidth={1.7} />
      <path d="M6.5 1H17.5V11.3A3.93 4.06 0 0 1 13.57 15.36V18.05C14.2 18.05 16.64 18.3 16.64 20.3V20.9H7.36V20.3C7.36 18.3 9.8 18.05 10.43 18.05V15.36A3.93 4.06 0 0 1 6.5 11.3Z" fill="#ffb902" stroke="none" />
      <path d="M15.14 3.3V10.4a2.6 2.4 0 0 1-2.6 2.4" stroke="#fed67b" strokeWidth={1.6} />
      <path d="M4.15 23V21.45a.7.7 0 0 1 .7-.7h14.3a.7.7 0 0 1 .7.7V23Z" fill="#8e5530" stroke="none" />
    </>
  ),
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  pencil: (
    <>
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4z" />
      <path d="M14.5 5.5l3 3" />
    </>
  ),
  paste: (
    <>
      <rect x="8.5" y="2.5" width="7" height="4" rx="1.2" />
      <path d="M8.5 4.5H7a2.5 2.5 0 0 0-2.5 2.5v11.5A2.5 2.5 0 0 0 7 21h10a2.5 2.5 0 0 0 2.5-2.5V7A2.5 2.5 0 0 0 17 4.5h-1.5" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />
    </>
  ),
  grip: (
    <>
      <circle cx="9" cy="6" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="15" cy="6" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="9" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="9" cy="18" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="15" cy="18" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  flag: <path d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  camera: (
    <>
      <path d="M4 8h3l2-3h6l2 3h3v12H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  cloud: <path d="M7 18a5 5 0 1 1 1.2-9.85A6 6 0 0 1 19.5 10.5 3.75 3.75 0 0 1 18 18z" />,
  cloudCheck: (
    <>
      <path d="M7 18a5 5 0 1 1 1.2-9.85A6 6 0 0 1 19.5 10.5 3.75 3.75 0 0 1 18 18z" />
      <path d="M9.5 13.5l2 2 3.5-3.5" />
    </>
  ),
  download: <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
  upload: <path d="M12 16V5M7 10l5-5 5 5M5 20h14" />,
  logout: <path d="M9 4H5v16h4M14 8l4 4-4 4M18 12H9" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  // Do tamanho do +, com os riscos perto do meio: dentro de um círculo não parece puxada para a direita.
  list: <path d="M8.5 7h10M8.5 12h10M8.5 17h10M4.8 7h.01M4.8 12h.01M4.8 17h.01" />,
  weight: <path d="M4 20h16M6 20l2-11h8l2 11M9 9a3 3 0 0 1 6 0" />,
  grid: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
    </>
  ),
  heart: (
    <>
      <path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z" />
      <path d="M4.5 12.5h4l1.6-2.6 2.6 5 1.6-2.4h5" />
    </>
  ),
  // Triângulo cheio de cantos arredondados (abre um menu; gira 180° quando ele está aberto).
  caret: <path d="M5 8.5h14L12 16.5z" fill="currentColor" />,
  // Calendário: sequência de semanas (chama) e dias de descanso (lua).
  flame: <path d="M12 22c-3.9 0-7-2.9-7-6.8 0-2.9 1.7-5 3.3-6.8.5 1.6 1.4 2.6 2.4 3.1C10.4 8 11.6 4.8 14.6 2c.2 3.5 1.6 5.5 3 7.4 1 1.4 1.4 3 1.4 4.6 0 4.6-3 8-7 8z" fill="currentColor" stroke="none" />,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="currentColor" stroke="none" />,
  // Alongamento: Tabler Icons "stretching" (licença MIT, @tabler/icons 3.49.0).
  stretch: (
    <>
      <path d="M15 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" />
      <path d="M5 20l5 -.5l1 -2" />
      <path d="M18 20v-5h-5.5l2.5 -6.5l-5.5 1l1.5 2" />
    </>
  ),
  // Mobilidade: Material Design Icons "rotate-orbit" (Pictogrammers, licença Apache 2.0), preenchido.
  mobility: (
    <path
      fill="currentColor"
      stroke="none"
      d="M8,14.25L4.75,11H7C7.25,5.39 9.39,1 12,1C14,1 15.77,3.64 16.55,7.45C20.36,8.23 23,10 23,12C23,13.83 20.83,15.43 17.6,16.3L17.89,14.27C19.8,13.72 21,12.91 21,12C21,10.94 19.35,10 16.87,9.5C16.95,10.29 17,11.13 17,12C17,18.08 14.76,23 12,23C10.17,23 8.57,20.83 7.7,17.6L9.73,17.89C10.28,19.8 11.09,21 12,21C13.66,21 15,16.97 15,12C15,11 14.95,10.05 14.85,9.15C13.95,9.05 13,9 12,9L10.14,9.06L10.43,7.05L12,7C12.87,7 13.71,7.05 14.5,7.13C14,4.65 13.06,3 12,3C10.46,3 9.18,6.5 9,11H11.25L8,14.25M14.25,16L11,19.25V17C5.39,16.75 1,14.61 1,12C1,10.17 3.17,8.57 6.4,7.7L6.11,9.73C4.2,10.28 3,11.09 3,12C3,13.54 6.5,14.82 11,15V12.75L14.25,16Z"
    />
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  refresh: <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />,
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
    </>
  ),
  archive: <path d="M4 8h16v12H4zM3 4h18v4H3zM10 12h4" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  moreV: (
    <>
      <circle cx="12" cy="5" r="1.7" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none" />
      <circle cx="12" cy="19" r="1.7" fill="currentColor" stroke="none" />
    </>
  ),
  book: <path d="M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4zM5 16a4 4 0 0 1 4-4h10" />,
  sort: <path d="M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3" />,
  swap: <path d="M4 7h13l-3-3M20 17H7l3 3" />,
  lines: <path d="M4 8h16M4 12h16M4 16h16" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </>
  ),
  bell: (
    <>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </>
  ),
};

export type IconName = keyof typeof PATHS;

interface Props {
  name: IconName;
  size?: number;
  stroke?: number;
  className?: string;
  color?: string;
}

export function Icon({ name, size = 22, stroke = 2, className, color }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      style={{ flex: '0 0 auto', ...(color ? { color } : {}) }}
    >
      {PATHS[name]}
    </svg>
  );
}
