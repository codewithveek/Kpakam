/** The Kpakam mark: three slanted bars in brand blue (docs/brand). Decorative; label the link around it. */
export function BrandMark({ size = 24 }: { readonly size?: number }) {
  return (
    <svg viewBox="8 13 84 74" width={size} height={(size * 74) / 84} aria-hidden="true" focusable="false">
      <path
        d="M24.32 13.11L78.38 13.11L62.07 33.51L8 33.51L24.32 13.11ZM31.13 39.81L85.19 39.81L68.88 60.19L14.81 60.19L31.13 39.81ZM92 66.49L37.94 66.49L21.62 86.89L75.69 86.89L92 66.49Z"
        fill="var(--color-brand)"
      />
    </svg>
  );
}
