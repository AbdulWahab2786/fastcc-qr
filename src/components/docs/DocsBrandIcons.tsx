import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

export function ClaudeIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path
        d="M12 2.5v4.2M12 17.3v4.2M4.3 6.2l3.4 2.4M16.3 15.4l3.4 2.4M19.7 6.2l-3.4 2.4M7.7 15.4l-3.4 2.4M2.5 12h4.2M17.3 12h4.2"
        stroke="#D97757"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="12" cy="12" r="2.2" fill="#D97757" />
    </svg>
  );
}

export function CursorIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path
        d="M12 2.5 20.5 7.4v9.2L12 21.5 3.5 16.6V7.4L12 2.5Z"
        stroke="#0F172A"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M12 2.5v9.5m0 0 8.5-4.6M12 12l-8.5-4.6M12 12v9.5"
        stroke="#0F172A"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function WindsurfIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path
        d="M4 16.5c3.5-6.5 8.5-10 15.5-11-2 4.5-4.2 7.2-6.5 8.5 2-.5 4.2-.3 6.5.7-3.5 3.2-7.5 4.3-12 3.3-1.3-.3-2.5-.8-3.5-1.5Z"
        stroke="#0F172A"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function OpenApiChatGptIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="8.5" stroke="#16A34A" strokeWidth="1.75" />
      <path
        d="M9.5 8.2c-1 0-1.5.6-1.5 1.5v1.1c0 .7-.4 1.2-1 1.2.6 0 1 .5 1 1.2v1.1c0 .9.5 1.5 1.5 1.5M14.5 8.2c1 0 1.5.6 1.5 1.5v1.1c0 .7.4 1.2 1 1.2-.6 0-1 .5-1 1.2v1.1c0 .9-.5 1.5-1.5 1.5"
        stroke="#16A34A"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function N8nIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <circle cx="5.5" cy="12" r="2.2" stroke="#EA4B71" strokeWidth="1.75" />
      <circle cx="12" cy="7" r="2.2" stroke="#EA4B71" strokeWidth="1.75" />
      <circle cx="12" cy="17" r="2.2" stroke="#EA4B71" strokeWidth="1.75" />
      <circle cx="18.5" cy="12" r="2.2" stroke="#EA4B71" strokeWidth="1.75" />
      <path
        d="M7.4 10.8 10.1 8.4M7.4 13.2l2.7 2.4M13.9 8.4l2.7 2.4M13.9 15.6l2.7-2.4"
        stroke="#EA4B71"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ZapierIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path
        d="M12 3.5v17M3.5 12h17M6 6l12 12M18 6 6 18"
        stroke="#FF4F00"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MakeIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <rect
        x="4"
        y="5.5"
        width="3.6"
        height="13"
        rx="1"
        transform="rotate(-10 4 5.5)"
        stroke="#6D00CC"
        strokeWidth="1.75"
      />
      <rect
        x="10.2"
        y="5.5"
        width="3.6"
        height="13"
        rx="1"
        stroke="#6D00CC"
        strokeWidth="1.75"
      />
      <rect
        x="16.4"
        y="5.5"
        width="3.6"
        height="13"
        rx="1"
        stroke="#6D00CC"
        strokeWidth="1.75"
      />
    </svg>
  );
}

export function SlackIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path
        d="M9.5 4.5v15M14.5 4.5v15M4.5 9.5h15M4.5 14.5h15"
        stroke="#0F172A"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function WhatsAppIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path
        d="M12 3.5a8.5 8.5 0 0 0-7.3 12.8L3.7 20.3l4.1-1a8.5 8.5 0 1 0 4.2-15.8Z"
        stroke="#16A34A"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M9.3 9.2c.2-.4.4-.4.7-.4h.5c.2 0 .4.1.5.4l.6 1.5c.1.2 0 .4-.1.6l-.4.4c-.1.1-.2.3-.1.5.4.8 1.1 1.5 1.9 1.9.2.1.4 0 .5-.1l.4-.4c.2-.2.4-.2.6-.1l1.5.6c.3.1.4.3.4.5v.5c0 .3-.2.6-.6.8-.5.2-1.4.3-2.6-.2-1.4-.5-2.8-1.9-3.4-3.3-.5-1.2-.4-2.1-.1-2.7Z"
        fill="#16A34A"
      />
    </svg>
  );
}

export function CurlRestIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <rect
        x="3.5"
        y="4.5"
        width="17"
        height="15"
        rx="2.5"
        stroke="#2563EB"
        strokeWidth="1.75"
      />
      <path
        d="M8 9.5 10.8 12 8 14.5M12.5 14.5H16"
        stroke="#2563EB"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
