import type { ReactNode } from "react";

function Icon({ children, size = 18 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      className="ico"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const IconSelect = () => (
  <Icon>
    <path d="M6 4l12 7.5-5.2 1.3L10.5 18z" />
  </Icon>
);
export const IconDraw = () => (
  <Icon>
    <path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4" />
    <path d="M12 9v6M9 12h6" />
  </Icon>
);
export const IconTrash = () => (
  <Icon>
    <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5" />
  </Icon>
);
export const IconUndo = () => (
  <Icon>
    <path d="M9 7L4 12l5 5" />
    <path d="M4 12h10a6 6 0 010 12" transform="translate(0 -6)" />
  </Icon>
);
export const IconRedo = () => (
  <Icon>
    <path d="M15 7l5 5-5 5" />
    <path d="M20 12H10a6 6 0 000 12" transform="translate(0 -6)" />
  </Icon>
);
export const IconDiscard = () => (
  <Icon>
    <path d="M5 5l14 14M19 5L5 19" />
  </Icon>
);
export const IconPlay = () => (
  <Icon>
    <path d="M7 4.5v15l12-7.5z" fill="currentColor" />
  </Icon>
);
export const IconPause = () => (
  <Icon>
    <path d="M7 5v14M17 5v14" strokeWidth="3" />
  </Icon>
);
export function IconVolume({ level }: { level: number }) {
  return (
    <Icon>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
      {level === 0 ? (
        <path d="M16 9.5l5 5M21 9.5l-5 5" />
      ) : (
        <>
          <path d="M15.5 9.5a3.5 3.5 0 010 5" />
          {level > 0.5 && <path d="M18 7a7 7 0 010 10" />}
        </>
      )}
    </Icon>
  );
}
export const IconFullscreen = () => (
  <Icon>
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
  </Icon>
);
export const IconSave = () => (
  <Icon>
    <path d="M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6" />
  </Icon>
);
export const IconCheck = () => (
  <Icon>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Icon>
);
export const IconExport = () => (
  <Icon>
    <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />
  </Icon>
);
export const IconMore = () => (
  <Icon>
    <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />
  </Icon>
);
export const IconLayout = () => (
  <Icon>
    <path d="M4 5h16v14H4zM15 5v14M4 14h11" />
  </Icon>
);
export const IconPlus = () => (
  <Icon>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
export const IconKeyboard = () => (
  <Icon>
    <path d="M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M7 14h10" />
  </Icon>
);
export const IconExpand = ({ on }: { on: boolean }) => (
  <Icon>
    {on ? (
      <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
    ) : (
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    )}
  </Icon>
);
export const IconRange = () => (
  <Icon>
    <path d="M7 5v14M17 5v14M7 12h10" />
  </Icon>
);
export const IconKey = () => (
  <Icon>
    <path d="M12 4l7 8-7 8-7-8z" />
  </Icon>
);
export const IconZoomIn = () => (
  <Icon>
    <path d="M5 12h14M12 5v14" />
  </Icon>
);
export const IconZoomOut = () => (
  <Icon>
    <path d="M5 12h14" />
  </Icon>
);
export const IconLock = () => (
  <Icon>
    <path d="M6 11h12v9H6zM9 11V8a3 3 0 016 0v3" />
  </Icon>
);
