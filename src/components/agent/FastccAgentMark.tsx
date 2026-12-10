interface FastccAgentMarkProps {
  className?: string;
}

/** Custom geometric QR-crosshair & command mark for FastCC Operations Copilot. */
export function FastccAgentMark({
  className = "h-4 w-4",
}: FastccAgentMarkProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      className={className}
    >
      <rect
        x="2.25"
        y="2.25"
        width="5.5"
        height="5.5"
        rx="1.2"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <rect
        x="12.25"
        y="2.25"
        width="5.5"
        height="5.5"
        rx="1.2"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <rect
        x="2.25"
        y="12.25"
        width="5.5"
        height="5.5"
        rx="1.2"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path
        d="M12.5 12.5H15.2V15.2H12.5zM15.8 15.8H18V18H15.8zM15.8 12.2H18V14.2H15.8zM12.2 15.8H14.2V18H12.2z"
        fill="currentColor"
      />
    </svg>
  );
}
