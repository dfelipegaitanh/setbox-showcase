export function SetboxLogo({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="8 8 48 48"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        fill="currentColor"
        d="M18.6 33.6a12.6 12.6 0 0 1 22.8-6.8l-3.3 2.7a8.4 8.4 0 0 0-15.3 4.5v1.6h-4.2v-2Z"
      />
      <path
        fill="currentColor"
        d="M10.4 33.6 14.3 29.8 25.1 40.8 50.2 17.5 54 21.4 25.1 49.6Z"
      />
      <path
        fill="currentColor"
        d="M42.8 9.2 44.4 13.7 48.9 15.3 44.4 16.9 42.8 21.4 41.2 16.9 36.7 15.3 41.2 13.7Z"
      />
    </svg>
  );
}
